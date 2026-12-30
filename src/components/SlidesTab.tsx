import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import type { SlideItem, SlideLayout, WebinarProject } from '../types';
import { SlideCanvas } from './SlideCanvas';
import { buildStandaloneDeckHtml, slugifyFilename, triggerDownload } from '../utils/exports';

interface SlidesTabProps {
  webinar: WebinarProject;
  onUpdateSlide: (slide: SlideItem) => Promise<void> | void;
}

const LAYOUT_OPTIONS: { value: SlideLayout; label: string }[] = [
  { value: 'cover', label: 'Cover' },
  { value: 'pillars', label: 'Agenda / Pillars' },
  { value: 'bullets', label: 'Key Points' },
  { value: 'comparison', label: 'Comparison Grid' },
  { value: 'formula', label: 'Formula / Math' },
  { value: 'live-demo', label: 'Live Demo' },
  { value: 'qa', label: 'Interactive Q&A' },
  { value: 'cta', label: 'Closing / CTA' },
];

export function SlidesTab({ webinar, onUpdateSlide }: SlidesTabProps) {
  const sorted = [...webinar.slides].sort((a, b) => a.order - b.order);
  const [activeIdx, setActiveIdx] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<SlideItem | null>(null);
  const [refining, setRefining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const safeIdx = Math.min(activeIdx, Math.max(0, sorted.length - 1));
  const activeSlide = sorted[safeIdx];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'ArrowRight') {
        setActiveIdx((i) => Math.min(sorted.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setActiveIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Escape' && presenting) {
        setPresenting(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sorted.length, editing, presenting]);

  if (!activeSlide) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        No slides in this webinar yet.
      </div>
    );
  }

  const startEdit = () => {
    setDraft({ ...activeSlide, bullets: [...activeSlide.bullets] });
    setEditing(true);
  };

  const handleSave = async () => {
    if (!draft) return;
    await onUpdateSlide(draft);
    setEditing(false);
    setDraft(null);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleRefine = async () => {
    setRefining(true);
    setError(null);
    try {
      const res = await fetch('/api/webinar/refine-slide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webinarTitle: webinar.title,
          author: webinar.author,
          slide: activeSlide,
          instruction: 'Make slide headline punchier, tighten bullets to crisp scannable phrases, and align speaker notes.',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to polish slide.');
      await onUpdateSlide({
        ...activeSlide,
        title: String(data.slide.title || activeSlide.title),
        subtitle: String(data.slide.subtitle || activeSlide.subtitle),
        bullets: Array.isArray(data.slide.bullets) ? data.slide.bullets.map(String).slice(0, 8) : activeSlide.bullets,
        speakerNotes: String(data.slide.speakerNotes || activeSlide.speakerNotes),
        scriptText: String(data.slide.scriptText || activeSlide.scriptText),
        cueNote: String(data.slide.cueNote || activeSlide.cueNote),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI refinement failed.');
    } finally {
      setRefining(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display text-slate-900">
            Presentation Deck
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            <span className="font-mono tabular-nums">{sorted.length} slides</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            Use arrow keys to navigate
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPresenting(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-4 h-4" />
            Present Fullscreen
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                buildStandaloneDeckHtml(webinar),
                `${slugifyFilename(webinar.title)}-deck.html`,
                'text/html;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Download Slide Deck
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Split: Thumbnail Rail + Active Slide Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Thumbnail Rail */}
        <div className="lg:col-span-3 space-y-2.5 lg:max-h-[680px] lg:overflow-y-auto studio-scroll pr-1">
          {sorted.map((s, idx) => {
            const active = idx === safeIdx;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActiveIdx(idx);
                  setEditing(false);
                }}
                className={`w-full text-left rounded-lg p-1.5 border transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50/50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <SlideCanvas
                  slide={s}
                  slideNumber={idx + 1}
                  totalSlides={sorted.length}
                  webinarTitle={webinar.title}
                  author={webinar.author}
                  coverImage={webinar.coverImage}
                  compact
                />
                <div className="flex items-center justify-between px-1 pt-1.5 text-xs">
                  <span className={`font-medium truncate ${active ? 'text-blue-900' : 'text-slate-700'}`}>
                    {idx + 1}. {s.title}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Stage + Controls + Speaker Notes */}
        <div className="lg:col-span-9 space-y-4">
          <SlideCanvas
            slide={activeSlide}
            slideNumber={safeIdx + 1}
            totalSlides={sorted.length}
            webinarTitle={webinar.title}
            author={webinar.author}
            coverImage={webinar.coverImage}
          />

          {/* Slide Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeIdx === 0}
                onClick={() => {
                  setActiveIdx((i) => Math.max(0, i - 1));
                  setEditing(false);
                }}
                className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-35 transition-colors"
                aria-label="Previous slide"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-mono tabular-nums text-slate-700 px-2">
                {safeIdx + 1} / {sorted.length}
              </span>
              <button
                type="button"
                disabled={safeIdx === sorted.length - 1}
                onClick={() => {
                  setActiveIdx((i) => Math.min(sorted.length - 1, i + 1));
                  setEditing(false);
                }}
                className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-35 transition-colors"
                aria-label="Next slide"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <Check className="w-3.5 h-3.5" />
                  Saved
                </span>
              )}
              <button
                type="button"
                disabled={refining}
                onClick={handleRefine}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {refining ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Refine Slide
              </button>
              <button
                type="button"
                onClick={editing ? () => setEditing(false) : startEdit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                {editing ? 'Cancel Edit' : 'Edit Slide'}
              </button>
            </div>
          </div>

          {/* Inline Editor OR Speaker Notes */}
          {editing && draft ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Slide Title</label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Layout</label>
                  <select
                    value={draft.layout}
                    onChange={(e) => setDraft({ ...draft, layout: e.target.value as SlideLayout })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white focus:outline-none focus:border-blue-600"
                  >
                    {LAYOUT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Subtitle</label>
                <input
                  type="text"
                  value={draft.subtitle}
                  onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Bullets (one per line, max 8)</label>
                <textarea
                  rows={4}
                  value={draft.bullets.join('\n')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      bullets: e.target.value
                        .split('\n')
                        .map((b) => b.trim())
                        .filter(Boolean)
                        .slice(0, 8),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Highlight Label</label>
                  <input
                    type="text"
                    value={draft.visualMetricLabel}
                    onChange={(e) => setDraft({ ...draft, visualMetricLabel: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Highlight Value / Formula</label>
                  <input
                    type="text"
                    value={draft.visualMetricValue}
                    onChange={(e) => setDraft({ ...draft, visualMetricValue: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Speaker Notes</label>
                <textarea
                  rows={2}
                  value={draft.speakerNotes}
                  onChange={(e) => setDraft({ ...draft, speakerNotes: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-3.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  <Save className="w-4 h-4" />
                  Save Changes
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="text-xs font-medium text-slate-500">
                Speaker Notes
                <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{activeSlide.timestampRange}</span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">
                {activeSlide.speakerNotes || 'No speaker notes for this slide.'}
              </p>
              {activeSlide.cueNote && (
                <p className="text-xs text-amber-800 pt-1">
                  <span className="font-medium">Stage cue: </span>
                  {activeSlide.cueNote}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Presentation Overlay */}
      {presenting && (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col">
          <div className="flex-1 flex items-center justify-center p-4 sm:p-10">
            <div className="w-full max-w-6xl">
              <SlideCanvas
                slide={activeSlide}
                slideNumber={safeIdx + 1}
                totalSlides={sorted.length}
                webinarTitle={webinar.title}
                author={webinar.author}
                coverImage={webinar.coverImage}
              />
            </div>
          </div>
          <div className="flex items-center justify-between px-6 py-3 bg-slate-900 border-t border-slate-800 text-slate-200">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeIdx === 0}
                onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-sm bg-slate-800 hover:bg-slate-700 disabled:opacity-35 rounded-lg"
              >
                <ChevronLeft className="w-4 h-4" />
                Prev
              </button>
              <button
                type="button"
                disabled={safeIdx === sorted.length - 1}
                onClick={() => setActiveIdx((i) => Math.min(sorted.length - 1, i + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 disabled:opacity-35 rounded-lg"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono tabular-nums text-slate-400 ml-2">
                {safeIdx + 1} / {sorted.length}
              </span>
            </div>
            <div className="hidden md:block text-xs text-slate-400 truncate max-w-lg">
              {activeSlide.speakerNotes}
            </div>
            <button
              type="button"
              onClick={() => setPresenting(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm bg-slate-800 hover:bg-slate-700 rounded-lg"
            >
              <Minimize2 className="w-4 h-4" />
              Exit
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
