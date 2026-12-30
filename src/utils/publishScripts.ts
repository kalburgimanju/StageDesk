import type { WebinarProject } from '../types';

export interface YouTubeChannelTarget {
  id: string;
  name: string;
  handle: string;
  channelId: string;
  profileKey: string;
  visibility: 'public' | 'unlisted' | 'private';
  enabled: boolean;
}

export interface LinkedInAccountTarget {
  id: string;
  name: string;
  type: 'person' | 'organization';
  organizationUrn: string;
  profileKey: string;
  enabled: boolean;
}

export function buildChannelsConfigJson(
  webinar: WebinarProject,
  youtubeChannels: YouTubeChannelTarget[],
  linkedinAccounts: LinkedInAccountTarget[]
): string {
  return JSON.stringify(
    {
      webinar: {
        id: webinar.id,
        title: webinar.title,
        subtitle: webinar.subtitle,
        author: webinar.author,
        durationMinutes: webinar.durationMinutes,
        scheduledAt: webinar.scheduledAt || '',
        youtubeTitle: webinar.youtubeTitle,
        youtubeDescription: webinar.youtubeDescription,
        youtubeTags: webinar.youtubeTags,
        linkedinTitle: webinar.linkedinTitle,
        linkedinCopy: webinar.linkedinCopy,
        publishedYoutubeUrl: webinar.publishedYoutubeUrl,
        publishedLinkedinUrl: webinar.publishedLinkedinUrl,
      },
      youtubeChannels,
      linkedinAccounts,
    },
    null,
    2
  );
}

export function buildEnvPublishTemplate(
  youtubeChannels: YouTubeChannelTarget[],
  linkedinAccounts: LinkedInAccountTarget[]
): string {
  const lines = [
    '# Copy this to your private .env file (never commit secrets to Git)',
    'YOUTUBE_CLIENT_ID=""',
    'YOUTUBE_CLIENT_SECRET=""',
    ...youtubeChannels.map((c) => `YOUTUBE_REFRESH_TOKEN_${c.profileKey}="" # ${c.name} (${c.handle || c.channelId || 'channel'})`),
    '',
    'LINKEDIN_CLIENT_ID=""',
    'LINKEDIN_CLIENT_SECRET=""',
    ...linkedinAccounts.map((a) => `LINKEDIN_ACCESS_TOKEN_${a.profileKey}="" # ${a.name} (${a.type})`),
  ];
  return lines.join('\n');
}

export function buildConnectCommands(
  youtubeChannels: YouTubeChannelTarget[],
  linkedinAccounts: LinkedInAccountTarget[]
): string {
  const lines = ['# Connect each YouTube channel once to generate its refresh token:'];
  for (const c of youtubeChannels) {
    lines.push(`node scripts/connect-channels.mjs --provider youtube --key ${c.profileKey} # ${c.name}`);
  }
  lines.push('');
  lines.push('# Connect each LinkedIn profile/page once to generate its access token:');
  for (const a of linkedinAccounts) {
    lines.push(`node scripts/connect-channels.mjs --provider linkedin --key ${a.profileKey} # ${a.name}`);
  }
  lines.push('');
  lines.push('# Dry-run before publishing live across all enabled channels:');
  lines.push('DRY_RUN=true bash scripts/publish-all.sh channels.config.json');
  lines.push('');
  lines.push('# Schedule live broadcasts + publish LinkedIn Event announcements:');
  lines.push('bash scripts/publish-all.sh channels.config.json');
  lines.push('');
  lines.push('# Or upload a recorded .webm webinar file to every enabled YouTube channel:');
  lines.push('bash scripts/publish-all.sh channels.config.json ./my-webinar.webm upload');
  return lines.join('\n');
}

export function buildPromoLaunchScript(
  webinar: WebinarProject,
  youtubeChannels: YouTubeChannelTarget[],
  linkedinAccounts: LinkedInAccountTarget[]
): string {
  const ytNames = youtubeChannels.filter((c) => c.enabled).map((c) => c.name).join(', ') || 'our YouTube channel';
  const liNames = linkedinAccounts.filter((a) => a.enabled).map((a) => a.name).join(', ') || 'LinkedIn Events';
  const pillarsList = webinar.pillars.map((p, i) => `${i + 1}. ${p}`).join('\n');

  return [
    `# Multi-Channel Launch & Promo Script`,
    `Webinar: ${webinar.title}`,
    `Host: ${webinar.author}`,
    `Target YouTube Channels: ${ytNames}`,
    `Target LinkedIn Destinations: ${liNames}`,
    '',
    `## 1. 60-Second Teaser Video Script (YouTube Shorts / LinkedIn Video)`,
    `"Hi everyone, I am ${webinar.author}. On my upcoming ${webinar.durationMinutes}-minute live session, '${webinar.title}', we are skipping the hype and walking through the real numbers.`,
    `Here is what we will cover live:`,
    ...webinar.pillars.slice(0, 4).map((p) => `- ${p}`),
    `Plus open live Q&A at the end. Reserve your spot via the LinkedIn Event or set a reminder on ${ytNames} — see you live."`,
    '',
    `## 2. 24-Hour Reminder Post (LinkedIn & YouTube Community Tab)`,
    `Going live in 24 hours: ${webinar.title}`,
    '',
    `Hosted by ${webinar.author} · ${webinar.durationMinutes} minutes · Live Q&A`,
    '',
    pillarsList,
    '',
    webinar.publishedYoutubeUrl ? `YouTube Live link: ${webinar.publishedYoutubeUrl}` : 'YouTube Live link: [Insert after running publish-youtube.mjs]',
    webinar.publishedLinkedinUrl ? `LinkedIn Event RSVP: ${webinar.publishedLinkedinUrl}` : 'LinkedIn Event RSVP: [Insert LinkedIn Event URL]',
    '',
    `## 3. Going Live Now Pinned Comment`,
    `"We are live right now! Drop your city and the #1 question you want answered during Q&A. Every formula and calculation stays on screen — nothing hidden."`,
    '',
    `## 4. Replay Follow-Up Script`,
    `"Missed the live session? The full ${webinar.durationMinutes}-minute replay with timestamped chapters is now available on ${ytNames}. Watch the live ROI breakdown and comment your scenario for our next workshop."`,
  ].join('\n');
}

export function buildYoutubeNodeScript(): string {
  return `// Save as scripts/publish-youtube.mjs
// Run: node scripts/publish-youtube.mjs --config channels.config.json --all --mode broadcast
import fs from 'node:fs';
import path from 'node:path';

const args = { config: 'channels.config.json', mode: 'broadcast', dryRun: false, all: false };
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--config') args.config = process.argv[++i];
  else if (a === '--channel') args.channel = process.argv[++i];
  else if (a === '--mode') args.mode = process.argv[++i];
  else if (a === '--video') args.video = process.argv[++i];
  else if (a === '--all') args.all = true;
  else if (a === '--dry-run') args.dryRun = true;
}

async function getAccessToken(profileKey) {
  const refreshToken = process.env['YOUTUBE_REFRESH_TOKEN_' + profileKey];
  if (!process.env.YOUTUBE_CLIENT_ID || !process.env.YOUTUBE_CLIENT_SECRET || !refreshToken) {
    throw new Error('Missing YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, or YOUTUBE_REFRESH_TOKEN_' + profileKey);
  }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.YOUTUBE_CLIENT_ID,
      client_secret: process.env.YOUTUBE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error('Token refresh failed: ' + JSON.stringify(data));
  return data.access_token;
}

const config = JSON.parse(fs.readFileSync(path.resolve(args.config), 'utf8'));
const webinar = config.webinar;
const targets = (config.youtubeChannels || []).filter((c) => args.channel ? c.profileKey === args.channel : c.enabled !== false);

for (const ch of targets) {
  console.log('[YouTube]', ch.name, '(' + ch.profileKey + ')');
  if (args.dryRun) { console.log('  DRY RUN:', webinar.youtubeTitle || webinar.title); continue; }
  const token = await getAccessToken(ch.profileKey);
  const start = webinar.scheduledAt ? new Date(webinar.scheduledAt).toISOString() : new Date(Date.now() + 259200000).toISOString();
  const res = await fetch('https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet,status,contentDetails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      snippet: { title: (webinar.youtubeTitle || webinar.title).slice(0, 100), description: (webinar.youtubeDescription || '').slice(0, 5000), scheduledStartTime: start },
      status: { privacyStatus: ch.visibility || 'unlisted', selfDeclaredMadeForKids: false },
      contentDetails: { enableAutoStart: false, enableAutoStop: true, enableDvr: true },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data));
  console.log('  Broadcast ready: https://youtube.com/watch?v=' + data.id);
}
`;
}

export function buildLinkedinNodeScript(): string {
  return `// Save as scripts/publish-linkedin-events.mjs
// Run: node scripts/publish-linkedin-events.mjs --config channels.config.json --all
import fs from 'node:fs';
import path from 'node:path';

const args = { config: 'channels.config.json', dryRun: false, all: false };
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--config') args.config = process.argv[++i];
  else if (a === '--account') args.account = process.argv[++i];
  else if (a === '--all') args.all = true;
  else if (a === '--dry-run') args.dryRun = true;
}

const config = JSON.parse(fs.readFileSync(path.resolve(args.config), 'utf8'));
const webinar = config.webinar;
const targets = (config.linkedinAccounts || []).filter((a) => args.account ? a.profileKey === args.account : a.enabled !== false);

for (const acc of targets) {
  console.log('[LinkedIn]', acc.name, '(' + acc.profileKey + ')');
  if (args.dryRun) { console.log('  DRY RUN:', webinar.linkedinTitle || webinar.title); continue; }
  const token = process.env['LINKEDIN_ACCESS_TOKEN_' + acc.profileKey];
  if (!token) throw new Error('Missing LINKEDIN_ACCESS_TOKEN_' + acc.profileKey);
  let authorUrn = acc.type === 'organization' && acc.organizationUrn ? acc.organizationUrn : '';
  if (!authorUrn) {
    const me = await (await fetch('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: 'Bearer ' + token } })).json();
    authorUrn = 'urn:li:person:' + me.sub;
  }
  const eventUrl = webinar.publishedLinkedinUrl || webinar.publishedYoutubeUrl || '';
  const res = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
      'LinkedIn-Version': process.env.LINKEDIN_API_VERSION || '202501',
    },
    body: JSON.stringify({
      author: authorUrn,
      commentary: [webinar.linkedinTitle, '', webinar.linkedinCopy, eventUrl ? '\\nJoin: ' + eventUrl : ''].filter(Boolean).join('\\n').slice(0, 3000),
      visibility: 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    }),
  });
  if (!res.ok) throw new Error(await res.text());
  console.log('  Published:', res.headers.get('x-restli-id'));
}
`;
}
