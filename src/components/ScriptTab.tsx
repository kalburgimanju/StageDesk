import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Tv,
  X,
} from 'lucide-react';
import type { SlideItem, WebinarProject } from '../types';
import { buildFullScriptMarkdown, slugifyFilename, triggerDownload } from '../utils/exports';

interface ScriptTabProps {
  webinar: WebinarProject;
  onUpdateSlide: (slide: SlideItem) => Promise<void> | void;
}

export function ScriptTab({ webinar, onUpdateSlide }: ScriptTabProps) {
  const sorted = [...webinar.slides].sort((a, b) => a.order - b.order);
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftScript, setDraftScript] = useState('');
  const [draftCue, setDraftCue] = useState('');
  const [refiningId, setRefiningId] = useState<string | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  // Teleprompter state
  const [prompterOpen, setPrompterOpen] = useState(false);
  const [prompterPlaying, setPrompterPlaying] = useState(false);
  const [prompterSpeed, setPrompterSpeed] = useState(1.2);
  const [prompterFontSize, setPrompterFontSize] = useState(28);
  const [elapsedSec, setElapsedSec] = useState(0);
  const prompterScrollRef = useRef<HTMLDivElement>(null);

  const totalWords = sorted.reduce(
    (sum, s) => sum + (s.scriptText ? s.scriptText.trim().split(/\s+/).length : 0),
    0
  );
  const estMinutes = Math.max(1, Math.round(totalWords / 135));

  const filtered = sorted.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.title.toLowerCase().includes(q) ||
      s.scriptText.toLowerCase().includes(q) ||
      s.cueNote.toLowerCase().includes(q)
    );
  });

  // Auto-scroll teleprompter loop
  useEffect(() => {
    if (!prompterOpen || !prompterPlaying) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      if (prompterScrollRef.current) {
        prompterScrollRef.current.scrollTop += dt * prompterSpeed * 42;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [prompterOpen, prompterPlaying, prompterSpeed]);

  useEffect(() => {
    if (!prompterOpen || !prompterPlaying) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [prompterOpen, prompterPlaying]);

  const handleSave = async (slide: SlideItem) => {
    await onUpdateSlide({
      ...slide,
      scriptText: draftScript,
      cueNote: draftCue,
    });
    setEditingId(null);
    setSavedId(slide.id);
    setTimeout(() => setSavedId(null), 2000);
  };

  const handleRefine = async (slide: SlideItem) => {
    setRefiningId(slide.id);
    setRefineError(null);
    try {
      const res = await fetch('/api/webinar/refine-slide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webinarTitle: webinar.title,
          author: webinar.author,
          slide,
          instruction: 'Polish phrasing for smooth live delivery, deepen clarity with a grounded example, and keep pacing tight for the slide duration.',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not refine script segment.');
      const updated: SlideItem = {
        ...slide,
        scriptText: String(data.slide.scriptText || slide.scriptText),
        speakerNotes: String(data.slide.speakerNotes || slide.speakerNotes),
        cueNote: String(data.slide.cueNote || slide.cueNote),
      };
      await onUpdateSlide(updated);
      setSavedId(slide.id);
      setTimeout(() => setSavedId(null), 2000);
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : 'Refinement failed.');
    } finally {
      setRefiningId(null);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display text-slate-900">
            Full {webinar.durationMinutes}-Minute Spoken Script
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            <span className="font-mono tabular-nums">{totalWords.toLocaleString()} words</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span>~{estMinutes} min natural spoken pace (plus Q&A & live demo)</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search script..."
              className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 w-44 sm:w-52"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setPrompterOpen(true);
              setPrompterPlaying(false);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Tv className="w-4 h-4 text-blue-700" />
            Teleprompter
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                buildFullScriptMarkdown(webinar),
                `${slugifyFilename(webinar.title)}-script.md`,
                'text/markdown;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Export Script
          </button>
        </div>
      </div>

      {refineError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-2">
          <span>{refineError}</span>
          <button type="button" onClick={() => setRefineError(null)} className="text-red-500 hover:text-red-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Script Blocks */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No script sections match &ldquo;{search}&rdquo;.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((slide) => {
            const isEditing = editingId === slide.id;
            const isRefining = refiningId === slide.id;
            return (
              <article key={slide.id} className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="text-xs font-mono tabular-nums text-slate-500">
                      Slide {String(slide.order + 1).padStart(2, '0')}
                      <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                      {slide.timestampRange}
                      <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                      {slide.durationMinutes} min
                    </div>
                    <h3 className="text-lg font-semibold font-display text-slate-900 mt-1">
                      {slide.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {savedId === slide.id && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <Check className="w-3.5 h-3.5" />
                        Saved
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={isRefining}
                      onClick={() => handleRefine(slide)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {isRefining ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      Polish with AI
                    </button>
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(slide.id);
                          setDraftScript(slide.scriptText);
                          setDraftCue(slide.cueNote);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    )}
                  </div>
                </div>

                {!isEditing ? (
                  <div className="pt-4 space-y-4">
                    {slide.cueNote && (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2">
                        <span className="font-semibold">Stage cue: </span>
                        {slide.cueNote}
                      </div>
                    )}
                    <p className="text-[15px] leading-relaxed text-slate-800 max-w-3xl whitespace-pre-wrap">
                      {slide.scriptText}
                    </p>
                    {slide.speakerNotes && (
                      <div className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                        <span className="font-medium text-slate-700">Note: </span>
                        {slide.speakerNotes}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="pt-4 space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Stage / Screen Cue</label>
                      <input
                        type="text"
                        value={draftCue}
                        onChange={(e) => setDraftCue(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Verbatim Spoken Script</label>
                      <textarea
                        rows={7}
                        value={draftScript}
                        onChange={(e) => setDraftScript(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm leading-relaxed focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSave(slide)}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                      >
                        <Save className="w-4 h-4" />
                        Save Script
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Fullscreen Teleprompter Overlay */}
      {prompterOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-800 bg-slate-900">
            <div className="flex items-center gap-4">
              <span className="font-display font-semibold text-base text-white">Teleprompter</span>
              <span className="font-mono tabular-nums text-sm text-blue-300">
                {formatTimer(elapsedSec)} / {webinar.durationMinutes}:00
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 text-slate-300">
                Speed
                <input
                  type="range"
                  min={0.4}
                  max={3}
                  step={0.2}
                  value={prompterSpeed}
                  onChange={(e) => setPrompterSpeed(Number(e.target.value))}
                  className="w-24 accent-blue-500"
                />
                <span className="font-mono tabular-nums w-8">{prompterSpeed.toFixed(1)}×</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300">
                Text
                <input
                  type="range"
                  min={20}
                  max={44}
                  step={2}
                  value={prompterFontSize}
                  onChange={(e) => setPrompterFontSize(Number(e.target.value))}
                  className="w-20 accent-blue-500"
                />
                <span className="font-mono tabular-nums w-9">{prompterFontSize}px</span>
              </label>

              <button
                type="button"
                onClick={() => setPrompterPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                {prompterPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {prompterPlaying ? 'Pause' : 'Start Scroll'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setPrompterPlaying(false);
                  setElapsedSec(0);
                  if (prompterScrollRef.current) prompterScrollRef.current.scrollTop = 0;
                }}
                className="p-2 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800"
                aria-label="Reset teleprompter"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setPrompterPlaying(false);
                  setPrompterOpen(false);
                }}
                className="inline-flex items-center gap-1 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 rounded-lg"
              >
                <X className="w-4 h-4" />
                Close
              </button>
            </div>
          </div>

          <div
            ref={prompterScrollRef}
            className="flex-1 overflow-y-auto studio-scroll px-6 sm:px-16 py-24"
          >
            <div className="max-w-4xl mx-auto space-y-16 pb-[60vh]">
              {sorted.map((s) => (
                <div key={s.id} className="space-y-4">
                  <div className="text-sm font-mono tabular-nums text-blue-400">
                    Slide {s.order + 1} · {s.timestampRange} · {s.title}
                  </div>
                  {s.cueNote && (
                    <div className="text-sm text-amber-300 border border-amber-500/40 bg-amber-500/10 rounded-lg px-4 py-2">
                      Cue: {s.cueNote}
                    </div>
                  )}
                  <p
                    style={{ fontSize: `${prompterFontSize}px`, lineHeight: 1.55 }}
                    className="text-slate-100 font-normal tracking-wide whitespace-pre-wrap"
                  >
                    {s.scriptText}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
