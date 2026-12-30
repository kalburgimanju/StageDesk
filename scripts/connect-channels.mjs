#!/usr/bin/env node
/**
 * StageDesk — Local OAuth Token Connector
 * Connects an individual YouTube channel or LinkedIn account locally and prints
 * the env variable line to place in your private .env file.
 *
 * Usage:
 *   node scripts/connect-channels.mjs --provider youtube --key MAIN
 *   node scripts/connect-channels.mjs --provider linkedin --key PERSONAL
 */

import http from 'node:http';
import crypto from 'node:crypto';

const REDIRECT_URI = 'http://127.0.0.1:4280/callback';

function parseArgs(argv) {
  const args = { provider: 'youtube', key: 'MAIN' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--provider') args.provider = argv[++i];
    else if (argv[i] === '--key') args.key = argv[++i].toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  }
  return args;
}

async function main() {
  const { provider, key } = parseArgs(process.argv);
  const state = crypto.randomBytes(16).toString('hex');

  let authUrl = '';
  if (provider === 'youtube') {
    const clientId = process.env.YOUTUBE_CLIENT_ID;
    const clientSecret = process.env.YOUTUBE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new Error('Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in your shell before running.');
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      response_type: 'code',
      access_type: 'offline',
      prompt: 'select_account consent',
      scope: [
        'https://www.googleapis.com/auth/youtube.upload',
        'https://www.googleapis.com/auth/youtube.force-ssl',
        'https://www.googleapis.com/auth/youtube.readonly',
      ].join(' '),
      state,
    });
    authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  } else if (provider === 'linkedin') {
    const clientId = process.env.LINKEDIN_CLIENT_ID;
    const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new Error('Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in your shell before running.');
    }
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      scope: 'openid profile w_member_social',
      state,
    });
    authUrl = `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
  } else {
    throw new Error('Provider must be "youtube" or "linkedin".');
  }

  console.log(`\n1. Ensure redirect URI is registered in your developer app:\n   ${REDIRECT_URI}`);
  console.log(`\n2. Open this URL in your browser and select the target ${provider} account/channel:\n\n   ${authUrl}\n`);
  console.log('Waiting for OAuth callback on http://127.0.0.1:4280/callback ...');

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1:4280');
    if (url.pathname !== '/callback') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const code = url.searchParams.get('code');
    const returnedState = url.searchParams.get('state');
    if (!code || returnedState !== state) {
      res.writeHead(400);
      res.end('Invalid OAuth state or missing code.');
      server.close();
      return;
    }

    try {
      if (provider === 'youtube') {
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: process.env.YOUTUBE_CLIENT_ID,
            client_secret: process.env.YOUTUBE_CLIENT_SECRET,
            redirect_uri: REDIRECT_URI,
            grant_type: 'authorization_code',
          }),
        });
        const data = await tokenRes.json();
        if (!tokenRes.ok || !data.refresh_token) {
          throw new Error(JSON.stringify(data));
        }
        console.log(`\nAdd this line to your private .env (never commit it):\nYOUTUBE_REFRESH_TOKEN_${key}="${data.refresh_token}"\n`);
      } else {
        const tokenRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            client_id: process.env.LINKEDIN_CLIENT_ID,
            client_secret: process.env.LINKEDIN_CLIENT_SECRET,
            redirect_uri: REDIRECT_URI,
          }),
        });
        const data = await tokenRes.json();
        if (!tokenRes.ok || !data.access_token) {
          throw new Error(JSON.stringify(data));
        }
        console.log(`\nAdd this line to your private .env (never commit it):\nLINKEDIN_ACCESS_TOKEN_${key}="${data.access_token}"\n`);
      }

      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('Account connected. Check your terminal for the environment variable line.');
    } catch (err) {
      console.error('Token exchange failed:', err);
      res.writeHead(500);
      res.end('Token exchange failed.');
    } finally {
      server.close();
    }
  });

  server.listen(4280, '127.0.0.1');
}

main().catch((err) => {
  console.error('[Connector Error]', err.message);
  process.exit(1);
});
