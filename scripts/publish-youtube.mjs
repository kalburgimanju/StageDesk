#!/usr/bin/env node
/**
 * StageDesk — Multi-Channel YouTube Live & Video Publisher
 * Supports publishing a webinar/event to multiple YouTube channels using per-channel
 * OAuth2 refresh tokens stored in environment variables.
 *
 * Usage:
 *   node scripts/publish-youtube.mjs --config channels.config.json --dry-run
 *   node scripts/publish-youtube.mjs --config channels.config.json --channel MAIN --mode broadcast
 *   node scripts/publish-youtube.mjs --config channels.config.json --all --mode upload --video ./webinar.webm
 *
 * Required env vars:
 *   YOUTUBE_CLIENT_ID
 *   YOUTUBE_CLIENT_SECRET
 *   YOUTUBE_REFRESH_TOKEN_<PROFILE_KEY>   (e.g. YOUTUBE_REFRESH_TOKEN_MAIN)
 */

import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = { config: 'channels.config.json', mode: 'broadcast', dryRun: false, all: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--config') args.config = argv[++i];
    else if (a === '--channel') args.channel = argv[++i];
    else if (a === '--mode') args.mode = argv[++i];
    else if (a === '--video') args.video = argv[++i];
    else if (a === '--all') args.all = true;
    else if (a === '--dry-run') args.dryRun = true;
  }
  return args;
}

async function getAccessToken(profileKey) {
  const clientId = process.env.YOUTUBE_CLIENT_ID;
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET;
  const refreshToken = process.env[`YOUTUBE_REFRESH_TOKEN_${profileKey}`];

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      `Missing credentials for profile "${profileKey}". Set YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_REFRESH_TOKEN_${profileKey}.`
    );
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`Token refresh failed for ${profileKey}: ${data.error_description || data.error || res.status}`);
  }
  return data.access_token;
}

async function fetchChannelInfo(accessToken) {
  const res = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`channels.list failed: ${JSON.stringify(data)}`);
  return data.items?.[0] || null;
}

async function scheduleLiveBroadcast(accessToken, webinar, channel) {
  const scheduledStart = webinar.scheduledAt
    ? new Date(webinar.scheduledAt).toISOString()
    : new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();

  const body = {
    snippet: {
      title: (webinar.youtubeTitle || webinar.title).slice(0, 100),
      description: (webinar.youtubeDescription || '').slice(0, 5000),
      scheduledStartTime: scheduledStart,
    },
    status: {
      privacyStatus: channel.visibility || 'unlisted',
      selfDeclaredMadeForKids: false,
    },
    contentDetails: {
      enableAutoStart: false,
      enableAutoStop: true,
      enableDvr: true,
    },
  };

  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet,status,contentDetails',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(`liveBroadcasts.insert failed: ${JSON.stringify(data)}`);
  return {
    id: data.id,
    url: `https://youtube.com/watch?v=${data.id}`,
    studioUrl: `https://studio.youtube.com/video/${data.id}/livestreaming`,
  };
}

async function uploadVideoResumable(accessToken, webinar, channel, videoPath) {
  const absPath = path.resolve(videoPath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Video file not found: ${absPath}`);
  }
  const stat = fs.statSync(absPath);
  const mimeType = absPath.endsWith('.mp4') ? 'video/mp4' : 'video/webm';

  const metadata = {
    snippet: {
      title: (webinar.youtubeTitle || webinar.title).slice(0, 100),
      description: (webinar.youtubeDescription || '').slice(0, 5000),
      tags: Array.isArray(webinar.youtubeTags) ? webinar.youtubeTags.slice(0, 15) : [],
      categoryId: '27', // Education
    },
    status: {
      privacyStatus: channel.visibility || 'unlisted',
      selfDeclaredMadeForKids: false,
      ...(webinar.scheduledAt && channel.visibility === 'private'
        ? { publishAt: new Date(webinar.scheduledAt).toISOString() }
        : {}),
    },
  };

  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(stat.size),
        'X-Upload-Content-Type': mimeType,
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!initRes.ok) {
    throw new Error(`Upload init failed: ${await initRes.text()}`);
  }
  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) throw new Error('Missing resumable upload Location header.');

  const videoBuffer = fs.readFileSync(absPath);
  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': mimeType,
      'Content-Length': String(stat.size),
    },
    body: videoBuffer,
  });

  const data = await uploadRes.json();
  if (!uploadRes.ok) throw new Error(`Video upload failed: ${JSON.stringify(data)}`);
  return {
    id: data.id,
    url: `https://youtu.be/${data.id}`,
    studioUrl: `https://studio.youtube.com/video/${data.id}/edit`,
  };
}

async function main() {
  const args = parseArgs(process.argv);
  const cfgPath = path.resolve(args.config);
  if (!fs.existsSync(cfgPath)) {
    throw new Error(`Config file not found: ${cfgPath}`);
  }

  const config = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const webinar = config.webinar;
  const channels = (config.youtubeChannels || []).filter((ch) => {
    if (args.channel) return ch.profileKey === args.channel;
    return args.all ? ch.enabled !== false : ch.enabled !== false;
  });

  if (channels.length === 0) {
    console.log('No matching YouTube channels selected.');
    return;
  }

  for (const ch of channels) {
    console.log(`\n[YouTube] Target: ${ch.name} (${ch.profileKey}) · mode=${args.mode} · visibility=${ch.visibility}`);
    if (args.dryRun) {
      console.log(`  DRY RUN — Title: ${webinar.youtubeTitle || webinar.title}`);
      console.log(`  DRY RUN — Scheduled: ${webinar.scheduledAt || 'Immediate / Next Slot'}`);
      continue;
    }

    const accessToken = await getAccessToken(ch.profileKey);
    const info = await fetchChannelInfo(accessToken);
    console.log(`  Connected channel: ${info?.snippet?.title || 'Unknown'} (${info?.id || 'n/a'})`);

    if (args.mode === 'upload') {
      if (!args.video) throw new Error('--video <path> is required when --mode upload is used.');
      const res = await uploadVideoResumable(accessToken, webinar, ch, args.video);
      console.log(`  Uploaded: ${res.url} (Studio: ${res.studioUrl})`);
    } else {
      const res = await scheduleLiveBroadcast(accessToken, webinar, ch);
      console.log(`  Scheduled Live Broadcast: ${res.url} (Studio: ${res.studioUrl})`);
    }
  }
}

main().catch((err) => {
  console.error('[YouTube Publisher Error]', err.message);
  process.exit(1);
});
