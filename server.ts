import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  addAccountToSession,
  consumeOAuthState,
  createOAuthState,
  getRedirectUri,
  getSessionAccounts,
  isAllowedRequestOrigin,
  parseCookieHeader,
  removeSessionAccount,
  renderOAuthCallbackHtml,
  type OAuthProvider,
} from './server/oauthHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 500, message: 'Server API key is not configured. Please check Settings > Secrets.' };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return { status: 403, message: 'Gemini API key was rejected or lacks permission. Please verify it in Settings > Secrets.' };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return { status: 429, message: 'Rate limit or quota reached for the Gemini API. Please retry shortly or check your billing tier in Settings > Secrets.' };
  }
  return { status: 500, message: raw || 'Unexpected server error while generating webinar content.' };
}

function clampString(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'stagedesk' });
});

app.post('/api/webinar/generate', async (req: Request, res: Response) => {
  try {
    const topic = clampString(req.body?.topic, '', 400);
    const author = clampString(req.body?.author, 'Manjunath Kalburgi', 120);
    const audience = clampString(req.body?.audience, 'Entrepreneurs, working professionals, and digital creators', 200);
    const tone = clampString(req.body?.tone, 'Transparent, practical, executive', 60);
    const rawDuration = Number(req.body?.durationMinutes);
    const durationMinutes = Number.isFinite(rawDuration) ? Math.min(180, Math.max(15, Math.round(rawDuration))) : 60;
    const rawPillars = Array.isArray(req.body?.pillars)
      ? req.body.pillars.filter((p: unknown) => typeof p === 'string' && p.trim().length > 0).map((p: string) => p.trim().slice(0, 180)).slice(0, 10)
      : [];

    if (topic.length < 3) {
      res.status(400).json({ error: 'Please provide a clear webinar topic (at least 3 characters).' });
      return;
    }

    const ai = getGeminiClient();

    const pillarsText =
      rawPillars.length > 0
        ? rawPillars.map((p: string, i: number) => `${i + 1}. ${p}`).join('\n')
        : 'Derive 5 clear, high-impact teaching pillars tailored to the topic.';

    const schema = {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Compelling webinar title (max 110 chars).' },
        subtitle: { type: 'string', description: 'Concise subtitle explaining the promise (max 180 chars).' },
        pillars: {
          type: 'array',
          items: { type: 'string' },
          description: 'Exactly 5 concise key agenda takeaways/pillars.',
        },
        youtubeTitle: { type: 'string', description: 'SEO-optimized YouTube webinar title (max 100 chars).' },
        youtubeDescription: {
          type: 'string',
          description: 'Full YouTube video description including summary, key takeaways, and chapter timestamps starting at 00:00.',
        },
        youtubeTags: {
          type: 'array',
          items: { type: 'string' },
          description: '8 to 12 concise SEO tags for YouTube.',
        },
        linkedinTitle: { type: 'string', description: 'Clear LinkedIn Event headline (max 110 chars).' },
        linkedinCopy: {
          type: 'string',
          description: 'Professional LinkedIn Event announcement post with value bullets, host credit, and RSVP call-to-action.',
        },
        roiDefaults: {
          type: 'object',
          properties: {
            monthlyTraffic: { type: 'number' },
            conversionRate: { type: 'number' },
            offerPrice: { type: 'number' },
            adSpend: { type: 'number' },
            fulfillmentCostPerUnit: { type: 'number' },
            platformFeePercent: { type: 'number' },
          },
          required: ['monthlyTraffic', 'conversionRate', 'offerPrice', 'adSpend', 'fulfillmentCostPerUnit', 'platformFeePercent'],
        },
        modules: {
          type: 'array',
          description: '6 to 8 timed lesson-plan modules whose durationMinutes sum cleanly to the requested total duration.',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              startMinute: { type: 'number' },
              durationMinutes: { type: 'number' },
              objective: { type: 'string' },
              keyPoints: { type: 'array', items: { type: 'string' } },
              interactionPrompt: { type: 'string' },
              deliverable: { type: 'string' },
            },
            required: ['title', 'startMinute', 'durationMinutes', 'objective', 'keyPoints', 'interactionPrompt', 'deliverable'],
          },
        },
        slides: {
          type: 'array',
          description: '10 to 14 presentation slides synchronized with the full spoken script totaling the requested duration.',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              subtitle: { type: 'string' },
              layout: {
                type: 'string',
                enum: ['cover', 'bullets', 'comparison', 'formula', 'live-demo', 'pillars', 'qa', 'cta'],
              },
              bullets: { type: 'array', items: { type: 'string' } },
              speakerNotes: { type: 'string', description: 'Short presenter cues and key reminders (2-3 sentences).' },
              scriptText: {
                type: 'string',
                description: 'Natural, conversational verbatim spoken script for this slide segment including transitions, examples, and audience engagement prompts.',
              },
              timestampRange: { type: 'string', description: 'e.g. 00:00 - 04:00' },
              durationMinutes: { type: 'number' },
              cueNote: { type: 'string', description: 'Stage/screen cue e.g. Share live dashboard screen, Run chat poll, Pause for 3 seconds.' },
              visualMetricLabel: { type: 'string', description: 'Short label for a key stat or formula highlight on the slide.' },
              visualMetricValue: { type: 'string', description: 'Concise figure or formula e.g. (Rev - Cost) / Cost' },
            },
            required: [
              'title',
              'subtitle',
              'layout',
              'bullets',
              'speakerNotes',
              'scriptText',
              'timestampRange',
              'durationMinutes',
              'cueNote',
              'visualMetricLabel',
              'visualMetricValue',
            ],
          },
        },
      },
      required: [
        'title',
        'subtitle',
        'pillars',
        'youtubeTitle',
        'youtubeDescription',
        'youtubeTags',
        'linkedinTitle',
        'linkedinCopy',
        'roiDefaults',
        'modules',
        'slides',
      ],
    };

    const prompt = `Create a complete, production-ready ${durationMinutes}-minute webinar package authored and hosted by "${author}".

Topic: ${topic}
Target Audience: ${audience}
Delivery Tone: ${tone}
Required Key Pillars / Agenda Items:
${pillarsText}

Requirements:
- Build 6 to 7 lesson-plan modules whose durationMinutes add up precisely to ${durationMinutes} minutes, starting at minute 0.
- Build 12 presentation slides covering the full ${durationMinutes} minutes seamlessly (first slide layout: "cover", include at least one "comparison", one "pillars", one "formula", one "live-demo", one "qa", and final slide layout: "cta").
- Write rich, realistic, ready-to-read verbatim spoken scriptText for every slide so the host can present straight from the teleprompter without improvising. Mention "${author}" naturally in the intro and closing CTA.
- Include realistic numeric roiDefaults relevant to the topic (use practical USD or unit numbers).
- Provide complete, honest YouTube SEO metadata (with timestamp chapters starting at 00:00) and a high-converting LinkedIn Event post.
- Avoid hype fluff, fake guaranteed income claims, or generic filler. Keep numbers transparent and grounded.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are an executive webinar producer, instructional designer, and speechwriter. Produce crisp, practical, well-structured, honest webinar packages with realistic pacing for live YouTube and LinkedIn broadcasts. Always adhere strictly to the JSON schema.',
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'The model returned an empty response. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({ webinar: parsed });
  } catch (err) {
    const formatted = formatError(err);
    console.error('Webinar generation error:', err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/webinar/refine-slide', async (req: Request, res: Response) => {
  try {
    const webinarTitle = clampString(req.body?.webinarTitle, 'Webinar', 160);
    const author = clampString(req.body?.author, 'Manjunath Kalburgi', 120);
    const instruction = clampString(req.body?.instruction, 'Make this clearer, tighter, and more engaging with a concrete example.', 400);
    const slide = req.body?.slide;

    if (!slide || typeof slide.title !== 'string') {
      res.status(400).json({ error: 'Valid slide payload is required.' });
      return;
    }

    const ai = getGeminiClient();
    const schema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
        bullets: { type: 'array', items: { type: 'string' } },
        speakerNotes: { type: 'string' },
        scriptText: { type: 'string' },
        cueNote: { type: 'string' },
      },
      required: ['title', 'subtitle', 'bullets', 'speakerNotes', 'scriptText', 'cueNote'],
    };

    const prompt = `Refine this webinar slide and its verbatim spoken script for "${webinarTitle}" hosted by ${author}.

Current Slide Title: ${slide.title}
Current Subtitle: ${slide.subtitle || ''}
Current Bullets: ${(Array.isArray(slide.bullets) ? slide.bullets : []).join(' | ')}
Current Script: ${slide.scriptText || ''}
Duration: ${slide.durationMinutes || 5} minutes

Requested Refinement: ${instruction}

Keep it crisp, realistic, conversational, and presenter-ready.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'You are a webinar speechwriter and presentation editor. Return clean, refined slide copy and spoken teleprompter script in valid JSON.',
      generation_config: { thinking_level: 'minimal' },
      response_format: { type: 'text', mime_type: 'application/json', schema },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty response while refining slide.' });
      return;
    }
    res.json({ slide: JSON.parse(rawText) });
  } catch (err) {
    const formatted = formatError(err);
    console.error('Slide refine error:', err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/webinar/generate-promo', async (req: Request, res: Response) => {
  try {
    const title = clampString(req.body?.title, '', 160);
    const author = clampString(req.body?.author, 'Manjunath Kalburgi', 120);
    const topic = clampString(req.body?.topic, '', 400);
    const pillars = Array.isArray(req.body?.pillars) ? req.body.pillars.slice(0, 10) : [];
    const scheduledAt = clampString(req.body?.scheduledAt, '', 60);
    const chapters = clampString(req.body?.chapters, '', 2000);

    if (!title) {
      res.status(400).json({ error: 'Webinar title is required.' });
      return;
    }

    const ai = getGeminiClient();
    const schema = {
      type: 'object',
      properties: {
        youtubeTitle: { type: 'string' },
        youtubeDescription: { type: 'string' },
        youtubeTags: { type: 'array', items: { type: 'string' } },
        linkedinTitle: { type: 'string' },
        linkedinCopy: { type: 'string' },
      },
      required: ['youtubeTitle', 'youtubeDescription', 'youtubeTags', 'linkedinTitle', 'linkedinCopy'],
    };

    const prompt = `Generate crisp YouTube and LinkedIn Event publishing copy for this live webinar:
Title: ${title}
Host: ${author}
Topic: ${topic}
Schedule: ${scheduledAt || 'Upcoming Live Session'}
Key Agenda Items: ${pillars.join('; ')}
Chapters:
${chapters}

Keep claims grounded, professional, and ready to paste directly into YouTube Studio and LinkedIn Events.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'You are a B2B event marketer writing clean, high-converting YouTube descriptions and LinkedIn Event announcements without spammy clickbait.',
      generation_config: { thinking_level: 'minimal' },
      response_format: { type: 'text', mime_type: 'application/json', schema },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty response while generating publishing copy.' });
      return;
    }
    res.json({ promo: JSON.parse(rawText) });
  } catch (err) {
    const formatted = formatError(err);
    console.error('Promo generation error:', err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// --- Multi-Channel YouTube & LinkedIn OAuth & Publishing Routes ---

app.get('/api/publish/status', (req: Request, res: Response) => {
  const cookies = parseCookieHeader(req.headers.cookie);
  const sid = cookies[SESSION_COOKIE_NAME];
  const accounts = getSessionAccounts(sid).map((a) => ({
    id: a.id,
    provider: a.provider,
    name: a.name,
    subtitle: a.subtitle,
    profileKey: a.profileKey,
    connectedAtIso: a.connectedAtIso,
  }));

  res.json({
    youtubeConfigured: Boolean(process.env['YOUTUBE_CLIENT_ID'] && process.env['YOUTUBE_CLIENT_SECRET']),
    linkedinConfigured: Boolean(process.env['LINKEDIN_CLIENT_ID'] && process.env['LINKEDIN_CLIENT_SECRET']),
    redirectUri: getRedirectUri('/auth/callback'),
    connectedAccounts: accounts,
  });
});

app.get('/api/auth/youtube/url', (req: Request, res: Response) => {
  const clientId = process.env['YOUTUBE_CLIENT_ID'];
  if (!clientId || !process.env['YOUTUBE_CLIENT_SECRET']) {
    res.status(400).json({
      error: 'YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET are not configured in Settings > Secrets.',
    });
    return;
  }
  const rawKey = typeof req.query['key'] === 'string' ? req.query['key'] : 'MAIN';
  const profileKey = rawKey.toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 40) || 'MAIN';
  const { state, nonce } = createOAuthState('youtube', profileKey);
  res.cookie(STATE_COOKIE_NAME, nonce, { ...STATE_COOKIE_OPTIONS, maxAge: 10 * 60 * 1000 });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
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
  res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
});

app.get('/api/auth/linkedin/url', (req: Request, res: Response) => {
  const clientId = process.env['LINKEDIN_CLIENT_ID'];
  if (!clientId || !process.env['LINKEDIN_CLIENT_SECRET']) {
    res.status(400).json({
      error: 'LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET are not configured in Settings > Secrets.',
    });
    return;
  }
  const rawKey = typeof req.query['key'] === 'string' ? req.query['key'] : 'PERSONAL';
  const profileKey = rawKey.toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 40) || 'PERSONAL';
  const { state, nonce } = createOAuthState('linkedin', profileKey);
  res.cookie(STATE_COOKIE_NAME, nonce, { ...STATE_COOKIE_OPTIONS, maxAge: 10 * 60 * 1000 });

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    scope: 'openid profile w_member_social',
    state,
  });
  res.json({ url: `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
  const cookies = parseCookieHeader(req.headers.cookie);
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = cookies[STATE_COOKIE_NAME];

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

  const consumed = !error && code ? consumeOAuthState(state, stateNonce) : null;
  if (!consumed || !code) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, consumed?.provider, error || 'Invalid OAuth state'));
    return;
  }

  try {
    const existingSid = cookies[SESSION_COOKIE_NAME];
    const sid = existingSid && existingSid.length >= 32 ? existingSid : crypto.randomBytes(32).toString('hex');

    if (consumed.provider === 'youtube') {
      const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: process.env['YOUTUBE_CLIENT_ID'] || '',
          client_secret: process.env['YOUTUBE_CLIENT_SECRET'] || '',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });
      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        error?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error || 'YouTube token exchange failed');
      }

      const chResp = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const chJson = (await chResp.json()) as {
        items?: Array<{ id?: string; snippet?: { title?: string; customUrl?: string } }>;
      };
      const ch = chJson.items?.[0];
      addAccountToSession(sid, {
        id: ch?.id || `yt-${consumed.profileKey}`,
        provider: 'youtube',
        name: ch?.snippet?.title || `YouTube (${consumed.profileKey})`,
        subtitle: ch?.snippet?.customUrl || ch?.id || consumed.profileKey,
        profileKey: consumed.profileKey,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        connectedAtIso: new Date().toISOString(),
      });
    } else {
      const tokenResp = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: process.env['LINKEDIN_CLIENT_ID'] || '',
          client_secret: process.env['LINKEDIN_CLIENT_SECRET'] || '',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });
      const tokenData = (await tokenResp.json()) as { access_token?: string; error?: string };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error || 'LinkedIn token exchange failed');
      }

      const meResp = await fetch('https://api.linkedin.com/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const me = (await meResp.json()) as { sub?: string; name?: string; email?: string };
      addAccountToSession(sid, {
        id: me.sub ? `urn:li:person:${me.sub}` : `li-${consumed.profileKey}`,
        provider: 'linkedin',
        name: me.name || `LinkedIn (${consumed.profileKey})`,
        subtitle: me.email || consumed.profileKey,
        profileKey: consumed.profileKey,
        accessToken: tokenData.access_token,
        connectedAtIso: new Date().toISOString(),
      });
    }

    res.cookie(SESSION_COOKIE_NAME, sid, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true, consumed.provider));
  } catch (err) {
    console.error('OAuth callback error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, consumed.provider, 'Token exchange failed'));
  }
});

app.post('/api/auth/disconnect', (req: Request, res: Response) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const sid = cookies[SESSION_COOKIE_NAME];
  const provider = req.body?.provider as OAuthProvider;
  const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : '';
  if (provider === 'youtube' || provider === 'linkedin') {
    removeSessionAccount(sid, provider, accountId);
  }
  res.json({ ok: true });
});

app.post('/api/publish/youtube', async (req: Request, res: Response) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  try {
    const cookies = parseCookieHeader(req.headers.cookie);
    const sid = cookies[SESSION_COOKIE_NAME];
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : '';
    const title = clampString(req.body?.title, '', 100);
    const description = clampString(req.body?.description, '', 5000);
    const visibility = ['public', 'unlisted', 'private'].includes(req.body?.visibility)
      ? req.body.visibility
      : 'unlisted';
    const scheduledAt = typeof req.body?.scheduledAt === 'string' && req.body.scheduledAt
      ? new Date(req.body.scheduledAt).toISOString()
      : new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();

    const account = getSessionAccounts(sid).find((a) => a.provider === 'youtube' && a.id === accountId);
    if (!account) {
      res.status(401).json({ error: 'Selected YouTube channel is not connected in this session.' });
      return;
    }

    const ytRes = await fetch(
      'https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet,status,contentDetails',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${account.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          snippet: { title, description, scheduledStartTime: scheduledAt },
          status: { privacyStatus: visibility, selfDeclaredMadeForKids: false },
          contentDetails: { enableAutoStart: false, enableAutoStop: true, enableDvr: true },
        }),
      }
    );
    const data = (await ytRes.json()) as { id?: string; error?: { message?: string } };
    if (!ytRes.ok || !data.id) {
      res.status(ytRes.status || 500).json({ error: data.error?.message || 'YouTube broadcast creation failed.' });
      return;
    }
    res.json({
      id: data.id,
      url: `https://youtube.com/watch?v=${data.id}`,
      studioUrl: `https://studio.youtube.com/video/${data.id}/livestreaming`,
    });
  } catch (err) {
    console.error('YouTube publish error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'YouTube publish failed.' });
  }
});

app.post('/api/publish/linkedin', async (req: Request, res: Response) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  try {
    const cookies = parseCookieHeader(req.headers.cookie);
    const sid = cookies[SESSION_COOKIE_NAME];
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : '';
    const title = clampString(req.body?.title, '', 200);
    const copy = clampString(req.body?.copy, '', 2600);
    const eventUrl = clampString(req.body?.eventUrl, '', 400);

    const account = getSessionAccounts(sid).find((a) => a.provider === 'linkedin' && a.id === accountId);
    if (!account) {
      res.status(401).json({ error: 'Selected LinkedIn account is not connected in this session.' });
      return;
    }

    const payload: Record<string, unknown> = {
      author: account.id,
      commentary: [title, '', copy, eventUrl ? `\nJoin / Register: ${eventUrl}` : ''].filter(Boolean).join('\n').slice(0, 3000),
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    };

    const liRes = await fetch('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${account.accessToken}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
        'LinkedIn-Version': process.env['LINKEDIN_API_VERSION'] || '202501',
      },
      body: JSON.stringify(payload),
    });

    if (!liRes.ok) {
      const errText = await liRes.text();
      res.status(liRes.status || 500).json({ error: errText || 'LinkedIn post failed.' });
      return;
    }

    res.json({ id: liRes.headers.get('x-restli-id') || 'published' });
  } catch (err) {
    console.error('LinkedIn publish error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'LinkedIn publish failed.' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StageDesk server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
