import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Link2,
  Loader2,
  Plus,
  Send,
  Terminal,
  Trash2,
  Unlink,
} from 'lucide-react';
import type { WebinarProject } from '../types';
import { slugifyFilename, triggerDownload } from '../utils/exports';
import {
  buildChannelsConfigJson,
  buildConnectCommands,
  buildEnvPublishTemplate,
  buildLinkedinNodeScript,
  buildPromoLaunchScript,
  buildYoutubeNodeScript,
  type LinkedInAccountTarget,
  type YouTubeChannelTarget,
} from '../utils/publishScripts';

interface ConnectedAccountMeta {
  id: string;
  provider: 'youtube' | 'linkedin';
  name: string;
  subtitle: string;
  profileKey: string;
  connectedAtIso: string;
}

interface PublishStatusResponse {
  youtubeConfigured: boolean;
  linkedinConfigured: boolean;
  redirectUri: string;
  connectedAccounts: ConnectedAccountMeta[];
}

interface ChannelScriptsPanelProps {
  webinar: WebinarProject;
  currentYoutubeTitle: string;
  currentYoutubeDescription: string;
  currentLinkedinTitle: string;
  currentLinkedinCopy: string;
  currentScheduledAt: string;
  currentYoutubeUrl: string;
  currentLinkedinUrl: string;
}

type ScriptTab = 'promo' | 'commands' | 'youtube' | 'linkedin' | 'config' | 'env';

const STORAGE_YT_KEY = 'stagedesk_yt_channels_v1';
const STORAGE_LI_KEY = 'stagedesk_li_accounts_v1';

const DEFAULT_YT_CHANNELS: YouTubeChannelTarget[] = [
  {
    id: 'yt-main',
    name: 'Main Channel',
    handle: '@manjunathkalburgi',
    channelId: '',
    profileKey: 'MAIN',
    visibility: 'public',
    enabled: true,
  },
  {
    id: 'yt-workshop',
    name: 'Workshop & Replays Channel',
    handle: '',
    channelId: '',
    profileKey: 'WORKSHOP',
    visibility: 'unlisted',
    enabled: true,
  },
];

const DEFAULT_LI_ACCOUNTS: LinkedInAccountTarget[] = [
  {
    id: 'li-personal',
    name: 'Manjunath Kalburgi (Personal)',
    type: 'person',
    organizationUrn: '',
    profileKey: 'PERSONAL',
    enabled: true,
  },
  {
    id: 'li-org',
    name: 'Company / Brand Page',
    type: 'organization',
    organizationUrn: 'urn:li:organization:YOUR_ORG_ID',
    profileKey: 'COMPANY_PAGE',
    enabled: true,
  },
];

function sanitizeKey(input: string, fallback: string): string {
  return (
    input
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || fallback
  );
}

export function ChannelScriptsPanel({
  webinar,
  currentYoutubeTitle,
  currentYoutubeDescription,
  currentLinkedinTitle,
  currentLinkedinCopy,
  currentScheduledAt,
  currentYoutubeUrl,
  currentLinkedinUrl,
}: ChannelScriptsPanelProps) {
  const [ytChannels, setYtChannels] = useState<YouTubeChannelTarget[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_YT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_YT_CHANNELS;
  });

  const [liAccounts, setLiAccounts] = useState<LinkedInAccountTarget[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_LI_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_LI_ACCOUNTS;
  });

  const [newYtName, setNewYtName] = useState('');
  const [newYtHandle, setNewYtHandle] = useState('');
  const [newYtVis, setNewYtVis] = useState<'public' | 'unlisted' | 'private'>('unlisted');

  const [newLiName, setNewLiName] = useState('');
  const [newLiType, setNewLiType] = useState<'person' | 'organization'>('organization');
  const [newLiUrn, setNewLiUrn] = useState('');

  const [activeScriptTab, setActiveScriptTab] = useState<ScriptTab>('commands');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Live OAuth status
  const [status, setStatus] = useState<PublishStatusResponse | null>(null);
  const [connectingProvider, setConnectingProvider] = useState<string | null>(null);
  const [publishingAccount, setPublishingAccount] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_YT_KEY, JSON.stringify(ytChannels));
    } catch {
      // ignore
    }
  }, [ytChannels]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LI_KEY, JSON.stringify(liAccounts));
    } catch {
      // ignore
    }
  }, [liAccounts]);

  const loadStatus = async () => {
    try {
      const res = await fetch('/api/publish/status', { credentials: 'include' });
      if (res.ok) {
        setStatus((await res.json()) as PublishStatusResponse);
      }
    } catch {
      // ignore network error on initial load
    }
  };

  useEffect(() => {
    loadStatus();
    const onMsg = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
        popupRef.current = null;
        setConnectingProvider(null);
        setActionMessage({ kind: 'ok', text: `Connected ${event.data.provider || 'account'} successfully.` });
        loadStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
        popupRef.current = null;
        setConnectingProvider(null);
        setActionMessage({ kind: 'err', text: event.data.error || 'OAuth connection failed.' });
      }
    };
    window.addEventListener('message', onMsg);
    return () => {
      window.removeEventListener('message', onMsg);
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, []);

  const handleConnect = async (provider: 'youtube' | 'linkedin', profileKey: string) => {
    setActionMessage(null);
    setConnectingProvider(`${provider}-${profileKey}`);
    try {
      const res = await fetch(`/api/auth/${provider}/url?key=${encodeURIComponent(profileKey)}`, {
        credentials: 'include',
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || `Could not start ${provider} sign-in.`);
      }
      const popup = window.open(data.url, 'stagedesk_oauth', 'width=600,height=700');
      if (!popup) {
        setConnectingProvider(null);
        setActionMessage({ kind: 'err', text: 'Please allow popups to connect your channel/account.' });
        return;
      }
      popupRef.current = popup;
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
        popupRef.current = null;
        setConnectingProvider(null);
        loadStatus();
      }, 600);
    } catch (err) {
      setConnectingProvider(null);
      setActionMessage({ kind: 'err', text: err instanceof Error ? err.message : 'OAuth error.' });
    }
  };

  const handleDisconnect = async (account: ConnectedAccountMeta) => {
    await fetch('/api/auth/disconnect', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: account.provider, accountId: account.id }),
    });
    loadStatus();
  };

  const handleLivePublishYouTube = async (account: ConnectedAccountMeta, visibility: 'public' | 'unlisted' | 'private' = 'unlisted') => {
    setPublishingAccount(account.id);
    setActionMessage(null);
    try {
      const res = await fetch('/api/publish/youtube', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: account.id,
          title: currentYoutubeTitle || webinar.title,
          description: currentYoutubeDescription,
          visibility,
          scheduledAt: currentScheduledAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create YouTube broadcast.');
      setActionMessage({ kind: 'ok', text: `Scheduled YouTube Live on ${account.name}: ${data.url}` });
    } catch (err) {
      setActionMessage({ kind: 'err', text: err instanceof Error ? err.message : 'YouTube publish error.' });
    } finally {
      setPublishingAccount(null);
    }
  };

  const handleLivePublishLinkedIn = async (account: ConnectedAccountMeta) => {
    setPublishingAccount(account.id);
    setActionMessage(null);
    try {
      const res = await fetch('/api/publish/linkedin', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: account.id,
          title: currentLinkedinTitle || webinar.title,
          copy: currentLinkedinCopy,
          eventUrl: currentLinkedinUrl || currentYoutubeUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to post to LinkedIn.');
      setActionMessage({ kind: 'ok', text: `Published LinkedIn announcement via ${account.name}.` });
    } catch (err) {
      setActionMessage({ kind: 'err', text: err instanceof Error ? err.message : 'LinkedIn publish error.' });
    } finally {
      setPublishingAccount(null);
    }
  };

  const addYoutubeChannel = () => {
    const name = newYtName.trim();
    if (!name) return;
    const key = sanitizeKey(name, `CH_${ytChannels.length + 1}`);
    setYtChannels((prev) => [
      ...prev,
      {
        id: `yt-${Date.now().toString(36)}`,
        name,
        handle: newYtHandle.trim(),
        channelId: '',
        profileKey: key,
        visibility: newYtVis,
        enabled: true,
      },
    ]);
    setNewYtName('');
    setNewYtHandle('');
  };

  const addLinkedinAccount = () => {
    const name = newLiName.trim();
    if (!name) return;
    const key = sanitizeKey(name, `LI_${liAccounts.length + 1}`);
    setLiAccounts((prev) => [
      ...prev,
      {
        id: `li-${Date.now().toString(36)}`,
        name,
        type: newLiType,
        organizationUrn: newLiUrn.trim(),
        profileKey: key,
        enabled: true,
      },
    ]);
    setNewLiName('');
    setNewLiUrn('');
  };

  const liveWebinarSnapshot: WebinarProject = {
    ...webinar,
    youtubeTitle: currentYoutubeTitle,
    youtubeDescription: currentYoutubeDescription,
    linkedinTitle: currentLinkedinTitle,
    linkedinCopy: currentLinkedinCopy,
    scheduledAt: currentScheduledAt,
    publishedYoutubeUrl: currentYoutubeUrl,
    publishedLinkedinUrl: currentLinkedinUrl,
  };

  const scriptContents: Record<ScriptTab, { label: string; filename: string; mime: string; content: string }> = {
    commands: {
      label: 'Run Commands',
      filename: 'run-multi-publish.sh',
      mime: 'text/x-shellscript;charset=utf-8',
      content: buildConnectCommands(ytChannels, liAccounts),
    },
    promo: {
      label: 'Launch Promo Script',
      filename: `${slugifyFilename(webinar.title)}-promo-script.md`,
      mime: 'text/markdown;charset=utf-8',
      content: buildPromoLaunchScript(liveWebinarSnapshot, ytChannels, liAccounts),
    },
    youtube: {
      label: 'publish-youtube.mjs',
      filename: 'publish-youtube.mjs',
      mime: 'text/javascript;charset=utf-8',
      content: buildYoutubeNodeScript(),
    },
    linkedin: {
      label: 'publish-linkedin-events.mjs',
      filename: 'publish-linkedin-events.mjs',
      mime: 'text/javascript;charset=utf-8',
      content: buildLinkedinNodeScript(),
    },
    config: {
      label: 'channels.config.json',
      filename: 'channels.config.json',
      mime: 'application/json;charset=utf-8',
      content: buildChannelsConfigJson(liveWebinarSnapshot, ytChannels, liAccounts),
    },
    env: {
      label: '.env.publish.example',
      filename: '.env.publish.example',
      mime: 'text/plain;charset=utf-8',
      content: buildEnvPublishTemplate(ytChannels, liAccounts),
    },
  };

  const currentDoc = scriptContents[activeScriptTab];

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const connectedYt = (status?.connectedAccounts || []).filter((a) => a.provider === 'youtube');
  const connectedLi = (status?.connectedAccounts || []).filter((a) => a.provider === 'linkedin');

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-xl font-semibold font-display text-slate-900">
            Multi-Channel Connections & Publish Scripts
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Connect multiple YouTube channels and LinkedIn accounts directly or export ready-to-run publishing scripts for any channel lineup.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            triggerDownload(
              buildChannelsConfigJson(liveWebinarSnapshot, ytChannels, liAccounts),
              'channels.config.json',
              'application/json;charset=utf-8'
            )
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export channels.config.json
        </button>
      </div>

      {actionMessage && (
        <div
          className={`p-3 rounded-lg border text-sm break-all ${
            actionMessage.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {actionMessage.text}
        </div>
      )}

      {/* Channel & Account Destination Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* YouTube Channels */}
        <div className="border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold font-display text-slate-900">YouTube Channels</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Select channels to include in multi-channel broadcasts and scripts.
              </p>
            </div>
            <button
              type="button"
              disabled={connectingProvider !== null}
              onClick={() => handleConnect('youtube', `CH_${ytChannels.length + 1}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {connectingProvider?.startsWith('youtube-') ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              Connect Channel
            </button>
          </div>

          {connectedYt.length > 0 && (
            <div className="space-y-2 border-b border-slate-100 pb-3">
              <div className="text-xs font-medium text-emerald-700">Live Connected Channels</div>
              {connectedYt.map((acc) => (
                <div
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/60 border border-emerald-200 rounded-lg px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{acc.name}</div>
                    <div className="text-slate-600 font-mono truncate">{acc.subtitle}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={publishingAccount === acc.id}
                      onClick={() => handleLivePublishYouTube(acc, 'unlisted')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 text-white rounded hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Send className="w-3 h-3" />
                      Schedule Live
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDisconnect(acc)}
                      className="p-1 text-slate-500 hover:text-red-600"
                      title="Disconnect"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="divide-y divide-slate-100">
            {ytChannels.map((ch) => (
              <div key={ch.id} className="py-2.5 flex items-center justify-between gap-3">
                <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ch.enabled}
                    onChange={(e) =>
                      setYtChannels((prev) =>
                        prev.map((item) => (item.id === ch.id ? { ...item, enabled: e.target.checked } : item))
                      )
                    }
                    className="mt-1 accent-blue-700"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{ch.name}</div>
                    <div className="text-xs text-slate-500 font-mono truncate">
                      YOUTUBE_REFRESH_TOKEN_{ch.profileKey} · {ch.visibility}
                    </div>
                  </div>
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <select
                    value={ch.visibility}
                    onChange={(e) =>
                      setYtChannels((prev) =>
                        prev.map((item) =>
                          item.id === ch.id
                            ? { ...item, visibility: e.target.value as 'public' | 'unlisted' | 'private' }
                            : item
                        )
                      )
                    }
                    className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                  >
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setYtChannels((prev) => prev.filter((item) => item.id !== ch.id))}
                    className="p-1 text-slate-400 hover:text-red-600"
                    aria-label="Remove YouTube channel"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
            <input
              type="text"
              value={newYtName}
              onChange={(e) => setNewYtName(e.target.value)}
              placeholder="Channel name (e.g., Kannada Tech)"
              className="flex-1 min-w-[140px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:border-blue-600"
            />
            <input
              type="text"
              value={newYtHandle}
              onChange={(e) => setNewYtHandle(e.target.value)}
              placeholder="@handle"
              className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:border-blue-600"
            />
            <select
              value={newYtVis}
              onChange={(e) => setNewYtVis(e.target.value as 'public' | 'unlisted' | 'private')}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
            >
              <option value="public">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="private">Private</option>
            </select>
            <button
              type="button"
              onClick={addYoutubeChannel}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </div>

        {/* LinkedIn Destinations */}
        <div className="border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold font-display text-slate-900">LinkedIn Event Accounts</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Target personal profiles or company pages for LinkedIn Event announcements.
              </p>
            </div>
            <button
              type="button"
              disabled={connectingProvider !== null}
              onClick={() => handleConnect('linkedin', `LI_${liAccounts.length + 1}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {connectingProvider?.startsWith('linkedin-') ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              Connect LinkedIn
            </button>
          </div>

          {connectedLi.length > 0 && (
            <div className="space-y-2 border-b border-slate-100 pb-3">
              <div className="text-xs font-medium text-emerald-700">Live Connected Accounts</div>
              {connectedLi.map((acc) => (
                <div
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/60 border border-emerald-200 rounded-lg px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{acc.name}</div>
                    <div className="text-slate-600 font-mono truncate">{acc.subtitle}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={publishingAccount === acc.id}
                      onClick={() => handleLivePublishLinkedIn(acc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 text-white rounded hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Send className="w-3 h-3" />
                      Post Event
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDisconnect(acc)}
                      className="p-1 text-slate-500 hover:text-red-600"
                      title="Disconnect"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="divide-y divide-slate-100">
            {liAccounts.map((acc) => (
              <div key={acc.id} className="py-2.5 flex items-center justify-between gap-3">
                <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acc.enabled}
                    onChange={(e) =>
                      setLiAccounts((prev) =>
                        prev.map((item) => (item.id === acc.id ? { ...item, enabled: e.target.checked } : item))
                      )
                    }
                    className="mt-1 accent-blue-700"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{acc.name}</div>
                    <div className="text-xs text-slate-500 font-mono truncate">
                      LINKEDIN_ACCESS_TOKEN_{acc.profileKey} · {acc.type}
                    </div>
                  </div>
                </label>
                <button
                  type="button"
                  onClick={() => setLiAccounts((prev) => prev.filter((item) => item.id !== acc.id))}
                  className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                  aria-label="Remove LinkedIn destination"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
            <input
              type="text"
              value={newLiName}
              onChange={(e) => setNewLiName(e.target.value)}
              placeholder="Account or Page name"
              className="flex-1 min-w-[140px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:border-blue-600"
            />
            <select
              value={newLiType}
              onChange={(e) => setNewLiType(e.target.value as 'person' | 'organization')}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
            >
              <option value="organization">Company Page</option>
              <option value="person">Personal</option>
            </select>
            {newLiType === 'organization' && (
              <input
                type="text"
                value={newLiUrn}
                onChange={(e) => setNewLiUrn(e.target.value)}
                placeholder="urn:li:organization:123"
                className="w-40 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-blue-600"
              />
            )}
            <button
              type="button"
              onClick={addLinkedinAccount}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </div>
      </div>

      {/* Script & Config Viewer */}
      <div className="border border-slate-200 rounded-xl overflow-hidden">
        <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto">
            <Terminal className="w-4 h-4 text-slate-500 mr-1.5 shrink-0" />
            {(Object.keys(scriptContents) as ScriptTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveScriptTab(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeScriptTab === tab
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                }`}
              >
                {scriptContents[tab].label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopy(activeScriptTab, currentDoc.content)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
            >
              {copiedKey === activeScriptTab ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedKey === activeScriptTab ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => triggerDownload(currentDoc.content, currentDoc.filename, currentDoc.mime)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              Download {currentDoc.filename}
            </button>
          </div>
        </div>

        <pre className="bg-slate-950 text-slate-100 p-5 text-xs leading-relaxed font-mono overflow-x-auto max-h-[380px] studio-scroll">
          <code>{currentDoc.content}</code>
        </pre>
      </div>

      {/* Plain OAuth Setup Summary */}
      <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5">
        <div className="font-semibold text-slate-800">
          Direct OAuth Status:{' '}
          <span>YouTube {status?.youtubeConfigured ? 'Configured' : 'Requires Settings > Secrets'}</span>
          <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
          <span>LinkedIn {status?.linkedinConfigured ? 'Configured' : 'Requires Settings > Secrets'}</span>
        </div>
        <div>
          To connect channels directly inside StageDesk, register callback URL{' '}
          <span className="font-mono text-slate-800">{`${window.location.origin}/auth/callback`}</span> in Google Cloud Console (YouTube Data API v3) and LinkedIn Developer Portal, then add{' '}
          <span className="font-mono text-slate-800">YOUTUBE_CLIENT_ID</span>,{' '}
          <span className="font-mono text-slate-800">YOUTUBE_CLIENT_SECRET</span>,{' '}
          <span className="font-mono text-slate-800">LINKEDIN_CLIENT_ID</span>, and{' '}
          <span className="font-mono text-slate-800">LINKEDIN_CLIENT_SECRET</span> in <strong>Settings &gt; Secrets</strong>.
          You can also run the downloaded <span className="font-mono">scripts/*.mjs</span> files locally anytime without modifying server secrets.
        </div>
      </div>
    </section>
  );
}
