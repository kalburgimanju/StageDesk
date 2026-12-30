import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  BookOpen,
  CloudUpload,
  FileText,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Plus,
  Presentation,
  Radio,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { auth, signInWithGoogle, signOutUser, testConnection } from './firebase';
import { FLAGSHIP_WEBINAR } from './data/flagshipWebinar';
import type { LessonModule, RecordingMeta, RoiDefaults, SlideItem, StudioTab, WebinarProject } from './types';
import {
  deleteWebinarFromCloud,
  fetchUserWebinars,
  saveNewWebinarToCloud,
  saveRecordingMetaToCloud,
  updateModuleInCloud,
  updateSlideInCloud,
  updateWebinarPublishMeta,
  updateWebinarRoiDefaults,
  upsertUserProfile,
} from './utils/webinarStorage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NewWebinarModal } from './components/NewWebinarModal';
import { OverviewTab } from './components/OverviewTab';
import { LessonPlanTab } from './components/LessonPlanTab';
import { ScriptTab } from './components/ScriptTab';
import { SlidesTab } from './components/SlidesTab';
import { LiveDemoRoiTab } from './components/LiveDemoRoiTab';
import { StudioPublishTab } from './components/StudioPublishTab';

const TABS: { id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'lesson-plan', label: 'Lesson Plan', icon: BookOpen },
  { id: 'script', label: 'Script', icon: FileText },
  { id: 'slides', label: 'Slides', icon: Presentation },
  { id: 'live-demo', label: 'Live Demo & ROI', icon: TrendingUp },
  { id: 'studio', label: 'Record & Publish', icon: Radio },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [webinars, setWebinars] = useState<WebinarProject[]>([FLAGSHIP_WEBINAR]);
  const [activeId, setActiveId] = useState<string>(FLAGSHIP_WEBINAR.id);
  const [activeTab, setActiveTab] = useState<StudioTab>('overview');
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const activeWebinar = webinars.find((w) => w.id === activeId) || webinars[0] || FLAGSHIP_WEBINAR;

  const showToast = (msg: string) => {
    setSyncMessage(msg);
    setTimeout(() => setSyncMessage(null), 2800);
  };

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        setLoadingCloud(true);
        try {
          await upsertUserProfile({
            uid: u.uid,
            displayName: u.displayName,
            email: u.email,
            photoURL: u.photoURL,
          });
          const cloudWebinars = await fetchUserWebinars(u.uid);
          if (cloudWebinars.length > 0) {
            setWebinars([FLAGSHIP_WEBINAR, ...cloudWebinars]);
            setActiveId(cloudWebinars[0].id);
          } else {
            setWebinars([FLAGSHIP_WEBINAR]);
          }
        } catch (err) {
          console.error('Cloud load error:', err);
        } finally {
          setLoadingCloud(false);
        }
      } else {
        setWebinars([FLAGSHIP_WEBINAR]);
        setActiveId(FLAGSHIP_WEBINAR.id);
      }
    });
    return unsub;
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    showToast('Signed out.');
  };

  const handleWebinarCreated = async (project: WebinarProject) => {
    if (user) {
      try {
        const saved = await saveNewWebinarToCloud(user.uid, project);
        setWebinars((prev) => [prev[0]?.isDemo ? prev[0] : FLAGSHIP_WEBINAR, saved, ...prev.filter((w) => !w.isDemo)]);
        setActiveId(saved.id);
        setActiveTab('overview');
        showToast('Webinar generated and saved to cloud.');
        return;
      } catch (err) {
        console.error('Save generated webinar error:', err);
      }
    }
    setWebinars((prev) => [...prev, project]);
    setActiveId(project.id);
    setActiveTab('overview');
    showToast(user ? 'Generated webinar locally.' : 'Generated! Sign in to save to cloud.');
  };

  const handleCloneFlagshipToCloud = async () => {
    if (!user) {
      await handleSignIn();
      return;
    }
    try {
      const saved = await saveNewWebinarToCloud(user.uid, {
        ...activeWebinar,
        isDemo: false,
      });
      setWebinars((prev) => [FLAGSHIP_WEBINAR, saved, ...prev.filter((w) => !w.isDemo && w.id !== saved.id)]);
      setActiveId(saved.id);
      showToast('Saved editable copy to your cloud library.');
    } catch (err) {
      console.error('Clone to cloud failed:', err);
      showToast('Could not save copy. Please try again.');
    }
  };

  const handleDeleteWebinar = async (id: string) => {
    const target = webinars.find((w) => w.id === id);
    if (!target || target.isDemo) return;
    if (user && !id.startsWith('local-')) {
      await deleteWebinarFromCloud(id);
    }
    const next = webinars.filter((w) => w.id !== id);
    setWebinars(next);
    if (activeId === id) setActiveId(next[0]?.id || FLAGSHIP_WEBINAR.id);
    showToast('Webinar removed.');
  };

  const handleUpdateModule = async (mod: LessonModule) => {
    setWebinars((prev) =>
      prev.map((w) =>
        w.id === activeWebinar.id
          ? { ...w, modules: w.modules.map((m) => (m.id === mod.id ? mod : m)) }
          : w
      )
    );
    if (user && !activeWebinar.isDemo && !activeWebinar.id.startsWith('local-')) {
      await updateModuleInCloud(activeWebinar.id, mod);
    }
  };

  const handleUpdateSlide = async (slide: SlideItem) => {
    setWebinars((prev) =>
      prev.map((w) =>
        w.id === activeWebinar.id
          ? { ...w, slides: w.slides.map((s) => (s.id === slide.id ? slide : s)) }
          : w
      )
    );
    if (user && !activeWebinar.isDemo && !activeWebinar.id.startsWith('local-')) {
      await updateSlideInCloud(activeWebinar.id, slide);
    }
  };

  const handleSaveRoiDefaults = async (roiDefaults: RoiDefaults) => {
    setWebinars((prev) =>
      prev.map((w) => (w.id === activeWebinar.id ? { ...w, roiDefaults } : w))
    );
    if (user && !activeWebinar.isDemo && !activeWebinar.id.startsWith('local-')) {
      await updateWebinarRoiDefaults(activeWebinar.id, roiDefaults);
    }
  };

  const handleSavePublishMeta = async (
    meta: Pick<
      WebinarProject,
      | 'status'
      | 'youtubeTitle'
      | 'youtubeDescription'
      | 'youtubeTags'
      | 'linkedinTitle'
      | 'linkedinCopy'
      | 'scheduledAt'
      | 'publishedYoutubeUrl'
      | 'publishedLinkedinUrl'
    >
  ) => {
    setWebinars((prev) =>
      prev.map((w) => (w.id === activeWebinar.id ? { ...w, ...meta } : w))
    );
    if (user && !activeWebinar.isDemo && !activeWebinar.id.startsWith('local-')) {
      await updateWebinarPublishMeta(activeWebinar.id, meta);
    }
  };

  const handleAddRecording = async (
    rec: Omit<RecordingMeta, 'id' | 'createdAtIso'>,
    localBlob: Blob
  ) => {
    let savedMeta: RecordingMeta = {
      ...rec,
      id: `rec-${Date.now().toString(36)}`,
      createdAtIso: new Date().toISOString(),
    };
    if (user && !activeWebinar.isDemo && !activeWebinar.id.startsWith('local-')) {
      savedMeta = {
        ...(await saveRecordingMetaToCloud(user.uid, activeWebinar.id, {
          title: rec.title,
          durationSec: rec.durationSec,
          sizeBytes: rec.sizeBytes,
          mimeType: rec.mimeType,
          mode: rec.mode,
          notes: rec.notes,
        })),
        localUrl: rec.localUrl,
      };
    }
    const { saveRecordingBlobLocal } = await import('./utils/webinarStorage');
    await saveRecordingBlobLocal(savedMeta.id, localBlob).catch(() => {});
    setWebinars((prev) =>
      prev.map((w) =>
        w.id === activeWebinar.id ? { ...w, recordings: [savedMeta, ...w.recordings] } : w
      )
    );
    showToast('Recording saved.');
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
        {/* Mobile Sidebar Backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar Navigation */}
        <aside
          className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[256px] shrink-0 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          } no-print`}
        >
          {/* Brand Wordmark */}
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
            <span className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap">
              StageDesk
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Primary Create Button */}
          <div className="p-4">
            <button
              type="button"
              onClick={() => {
                setNewModalOpen(true);
                setSidebarOpen(false);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New Webinar
            </button>
          </div>

          {/* Webinar Library List */}
          <div className="flex-1 overflow-y-auto studio-scroll px-3 space-y-1">
            <div className="px-2 py-1.5 text-xs font-medium text-slate-500">
              Your Webinars
            </div>
            {loadingCloud && (
              <div className="px-2 py-2 text-xs text-slate-400">Syncing library...</div>
            )}
            {webinars.map((w) => {
              const selected = w.id === activeWebinar.id;
              return (
                <div
                  key={w.id}
                  className={`group flex items-start justify-between gap-2 rounded-lg px-2.5 py-2.5 transition-colors ${
                    selected ? 'bg-blue-50 text-blue-950' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveId(w.id);
                      setSidebarOpen(false);
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="text-sm font-medium leading-snug line-clamp-2">{w.title}</div>
                    <div className="text-xs text-slate-500 mt-1 truncate">
                      {w.durationMinutes} min · {w.author}
                    </div>
                  </button>
                  {!w.isDemo && (
                    <button
                      type="button"
                      onClick={() => handleDeleteWebinar(w.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 transition-opacity shrink-0"
                      aria-label="Delete webinar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Account Footer */}
          <div className="p-4 border-t border-slate-200 space-y-2">
            {authError && <div className="text-xs text-red-600">{authError}</div>}
            {!authReady ? (
              <div className="text-xs text-slate-400">Checking session...</div>
            ) : user ? (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 truncate">
                    {user.displayName || 'Creator'}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg shrink-0"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign in with Google
              </button>
            )}
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Header */}
          <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-lg shrink-0"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="text-sm font-semibold font-display text-slate-900 truncate">
                  {activeWebinar.title}
                </div>
                <div className="text-xs text-slate-500 truncate hidden sm:block">
                  {activeWebinar.author}
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  {activeWebinar.durationMinutes} min
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  <span className="capitalize">{activeWebinar.status}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {syncMessage && (
                <span className="hidden md:inline text-xs font-medium text-emerald-700 whitespace-nowrap">
                  {syncMessage}
                </span>
              )}
              {(activeWebinar.isDemo || activeWebinar.id.startsWith('local-')) && (
                <button
                  type="button"
                  onClick={handleCloneFlagshipToCloud}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  {user ? 'Save Copy to Cloud' : 'Save to Cloud'}
                </button>
              )}
            </div>
          </header>

          {/* Segmented Tab Bar */}
          <div className="bg-white border-b border-slate-200 px-4 sm:px-8 overflow-x-auto no-print">
            <nav className="flex items-center gap-1 min-w-max py-2" aria-label="Studio sections">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {t.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Active Workspace Content */}
          <main className="flex-1 px-4 sm:px-8 py-8 max-w-[1280px] w-full mx-auto">
            {activeTab === 'overview' && (
              <OverviewTab
                webinar={activeWebinar}
                onNavigate={setActiveTab}
                onOpenNew={() => setNewModalOpen(true)}
              />
            )}
            {activeTab === 'lesson-plan' && (
              <LessonPlanTab webinar={activeWebinar} onUpdateModule={handleUpdateModule} />
            )}
            {activeTab === 'script' && (
              <ScriptTab webinar={activeWebinar} onUpdateSlide={handleUpdateSlide} />
            )}
            {activeTab === 'slides' && (
              <SlidesTab webinar={activeWebinar} onUpdateSlide={handleUpdateSlide} />
            )}
            {activeTab === 'live-demo' && (
              <LiveDemoRoiTab
                webinar={activeWebinar}
                onSaveRoiDefaults={handleSaveRoiDefaults}
              />
            )}
            {activeTab === 'studio' && (
              <StudioPublishTab
                webinar={activeWebinar}
                onSavePublishMeta={handleSavePublishMeta}
                onAddRecording={handleAddRecording}
              />
            )}
          </main>
        </div>

        <NewWebinarModal
          open={newModalOpen}
          onClose={() => setNewModalOpen(false)}
          onCreated={handleWebinarCreated}
          defaultAuthor={activeWebinar.author || 'Manjunath Kalburgi'}
        />
      </div>
    </ErrorBoundary>
  );
}
