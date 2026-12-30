#!/usr/bin/env node
/**
 * StageDesk — Multi-Account LinkedIn Event & Announcement Publisher
 * Supports publishing webinar event announcements (and Organization Events when
 * Community Management / Events API permissions are enabled) across multiple
 * LinkedIn profiles and Company Pages.
 *
 * Usage:
 *   node scripts/publish-linkedin-events.mjs --config channels.config.json --dry-run
 *   node scripts/publish-linkedin-events.mjs --config channels.config.json --account PERSONAL
 *   node scripts/publish-linkedin-events.mjs --config channels.config.json --all
 *
 * Required env vars:
 *   LINKEDIN_ACCESS_TOKEN_<PROFILE_KEY>   (e.g. LINKEDIN_ACCESS_TOKEN_PERSONAL)
 */

import fs from 'node:fs';
import path from 'node:path';

const LINKEDIN_API_VERSION = process.env.LINKEDIN_API_VERSION || '202501';

function parseArgs(argv) {
  const args = { config: 'channels.config.json', dryRun: false, all: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--config') args.config = argv[++i];
    else if (a === '--account') args.account = argv[++i];
    else if (a === '--all') args.all = true;
    else if (a === '--dry-run') args.dryRun = true;
  }
  return args;
}

async function fetchAuthorUrn(accessToken, account) {
  if (account.type === 'organization' && account.organizationUrn) {
    return account.organizationUrn;
  }
  const res = await fetch('https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (!res.ok || !data.sub) {
    throw new Error(`LinkedIn userinfo failed: ${JSON.stringify(data)}`);
  }
  return `urn:li:person:${data.sub}`;
}

async function publishEventPost(accessToken, authorUrn, webinar, account) {
  const eventUrl = webinar.publishedLinkedinUrl || webinar.publishedYoutubeUrl || '';
  const commentaryParts = [
    webinar.linkedinTitle ? `${webinar.linkedinTitle}\n` : '',
    webinar.linkedinCopy || webinar.subtitle || webinar.title,
    eventUrl ? `\nRegister / Join: ${eventUrl}` : '',
  ].filter(Boolean);

  const payload = {
    author: authorUrn,
    commentary: commentaryParts.join('\n').slice(0, 3000),
    visibility: 'PUBLIC',
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };

  if (eventUrl) {
    payload.content = {
      article: {
        source: eventUrl,
        title: (webinar.linkedinTitle || webinar.title).slice(0, 200),
        description: (webinar.subtitle || '').slice(0, 300),
      },
    };
  }

  const res = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
      'LinkedIn-Version': LINKEDIN_API_VERSION,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LinkedIn post failed for ${account.name} (${res.status}): ${errText}`);
  }

  return res.headers.get('x-restli-id') || 'published';
}

async function main() {
  const args = parseArgs(process.argv);
  const cfgPath = path.resolve(args.config);
  if (!fs.existsSync(cfgPath)) {
    throw new Error(`Config file not found: ${cfgPath}`);
  }

  const config = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const webinar = config.webinar;
  const accounts = (config.linkedinAccounts || []).filter((acc) => {
    if (args.account) return acc.profileKey === args.account;
    return args.all ? acc.enabled !== false : acc.enabled !== false;
  });

  if (accounts.length === 0) {
    console.log('No matching LinkedIn destinations selected.');
    return;
  }

  for (const acc of accounts) {
    console.log(`\n[LinkedIn] Target: ${acc.name} (${acc.type} · ${acc.profileKey})`);
    if (args.dryRun) {
      console.log(`  DRY RUN — Event Title: ${webinar.linkedinTitle || webinar.title}`);
      console.log(`  DRY RUN — Target URN: ${acc.organizationUrn || 'urn:li:person:<authenticated>'}`);
      continue;
    }

    const token = process.env[`LINKEDIN_ACCESS_TOKEN_${acc.profileKey}`];
    if (!token) {
      throw new Error(`Missing env var LINKEDIN_ACCESS_TOKEN_${acc.profileKey}`);
    }

    const authorUrn = await fetchAuthorUrn(token, acc);
    const postId = await publishEventPost(token, authorUrn, webinar, acc);
    console.log(`  Published announcement to ${authorUrn} (id: ${postId})`);
  }
}

main().catch((err) => {
  console.error('[LinkedIn Publisher Error]', err.message);
  process.exit(1);
});
