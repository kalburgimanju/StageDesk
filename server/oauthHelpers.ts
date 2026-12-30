import crypto from 'node:crypto';

export type OAuthProvider = 'youtube' | 'linkedin';

export interface ConnectedAccount {
  id: string;
  provider: OAuthProvider;
  name: string;
  subtitle: string;
  profileKey: string;
  accessToken: string;
  refreshToken?: string;
  connectedAtIso: string;
}

interface PendingStateEntry {
  provider: OAuthProvider;
  profileKey: string;
  nonceHash: string;
  expiresAt: number;
}

interface SessionEntry {
  accounts: ConnectedAccount[];
  expiresAt: number;
}

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;

const globalStore = globalThis as typeof globalThis & {
  __stagedeskOAuthStates?: Map<string, PendingStateEntry>;
  __stagedeskOAuthSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__stagedeskOAuthStates ??= new Map());
const sessions = (globalStore.__stagedeskOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'sd_oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'sd_oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(
  provider: OAuthProvider,
  profileKey: string
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    provider,
    profileKey,
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { provider: OAuthProvider; profileKey: string } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return null;
  if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) return null;

  return { provider: entry.provider, profileKey: entry.profileKey };
}

export function addAccountToSession(sessionId: string, account: ConnectedAccount): void {
  const now = Date.now();
  for (const [k, v] of sessions.entries()) {
    if (v.expiresAt <= now) sessions.delete(k);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
  const existing = sessions.get(sessionId);
  const accounts = existing
    ? existing.accounts.filter((a: ConnectedAccount) => !(a.provider === account.provider && a.id === account.id))
    : [];
  accounts.push(account);
  sessions.set(sessionId, { accounts, expiresAt: now + SESSION_TTL_MS });
}

export function getSessionAccounts(sessionId: string | undefined): ConnectedAccount[] {
  if (!sessionId) return [];
  const entry = sessions.get(sessionId);
  if (!entry) return [];
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return [];
  }
  return entry.accounts;
}

export function removeSessionAccount(
  sessionId: string | undefined,
  provider: OAuthProvider,
  accountId: string
): void {
  if (!sessionId) return;
  const entry = sessions.get(sessionId);
  if (!entry) return;
  entry.accounts = entry.accounts.filter((a: ConnectedAccount) => !(a.provider === provider && a.id === accountId));
}

export function renderOAuthCallbackHtml(
  success: boolean,
  provider?: OAuthProvider,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider }
    : { type: 'OAUTH_AUTH_ERROR', provider, error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Account connected. This window will close automatically.'
    : 'Connection failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Channel Connection</title></head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
