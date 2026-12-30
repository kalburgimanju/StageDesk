import React, { useState } from 'react';
import { Check, Download, Edit3, Printer, Save } from 'lucide-react';
import type { LessonModule, WebinarProject } from '../types';
import { buildLessonPlanMarkdown, slugifyFilename, triggerDownload } from '../utils/exports';

interface LessonPlanTabProps {
  webinar: WebinarProject;
  onUpdateModule: (mod: LessonModule) => Promise<void> | void;
}

const SEGMENT_COLORS = [
  'bg-blue-700',
  'bg-slate-800',
  'bg-blue-500',
  'bg-slate-600',
  'bg-emerald-700',
  'bg-slate-900',
  'bg-blue-900',
];

export function LessonPlanTab({ webinar, onUpdateModule }: LessonPlanTabProps) {
  const sorted = [...webinar.modules].sort((a, b) => a.order - b.order);
  const totalMinutes = sorted.reduce((acc, m) => acc + m.durationMinutes, 0) || webinar.durationMinutes;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<LessonModule | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const startEdit = (m: LessonModule) => {
    setEditingId(m.id);
    setDraft({ ...m, keyPoints: [...m.keyPoints] });
  };

  const handleSave = async () => {
    if (!draft) return;
    await onUpdateModule(draft);
    setEditingId(null);
    setDraft(null);
    setSavedNotice(draft.id);
    setTimeout(() => setSavedNotice(null), 2000);
  };

  const handleDownloadMd = () => {
    triggerDownload(
      buildLessonPlanMarkdown(webinar),
      `${slugifyFilename(webinar.title)}-lesson-plan.md`,
      'text/markdown;charset=utf-8'
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display text-slate-900">
            {webinar.durationMinutes}-Minute Lesson Plan
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            {sorted.length} modules
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{totalMinutes} min allocated</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            Host: {webinar.author}
          </p>
        </div>
        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadMd}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Download Markdown
          </button>
        </div>
      </div>

      {/* Visual Pacing Timeline Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between text-xs text-slate-500 mb-2.5">
          <span>Session Timeline Breakdown</span>
          <span className="font-mono tabular-nums">00:00 – {String(totalMinutes).padStart(2, '0')}:00</span>
        </div>
        <div className="flex h-3 rounded-md overflow-hidden gap-0.5 bg-slate-100">
          {sorted.map((mod, idx) => (
            <div
              key={mod.id}
              className={`${SEGMENT_COLORS[idx % SEGMENT_COLORS.length]} transition-opacity hover:opacity-85`}
              style={{ width: `${(mod.durationMinutes / totalMinutes) * 100}%` }}
              title={`${mod.title} (${mod.durationMinutes} min)`}
            />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-600">
          {sorted.map((mod, idx) => (
            <div key={mod.id} className="inline-flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-xs ${SEGMENT_COLORS[idx % SEGMENT_COLORS.length]}`} />
              <span className="font-mono tabular-nums text-slate-400">{mod.durationMinutes}m</span>
              <span>{mod.title}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Module Rows */}
      <div className="space-y-4">
        {sorted.map((mod, idx) => {
          const isEditing = editingId === mod.id && draft !== null;
          const endMin = mod.startMinute + mod.durationMinutes;

          return (
            <div key={mod.id} className="bg-white border border-slate-200 rounded-xl p-6">
              {!isEditing ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-mono tabular-nums text-slate-500">
                        Module {String(idx + 1).padStart(2, '0')}
                        <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                        {String(mod.startMinute).padStart(2, '0')}:00 – {String(endMin).padStart(2, '0')}:00
                        <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                        {mod.durationMinutes} min
                      </div>
                      <h3 className="text-lg font-semibold font-display text-slate-900 mt-1">
                        {mod.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 no-print">
                      {savedNotice === mod.id && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          Saved
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => startEdit(mod)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed max-w-3xl">
                    <span className="font-medium text-slate-900">Objective: </span>
                    {mod.objective}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-3 border-t border-slate-100">
                    <div className="md:col-span-6">
                      <div className="text-xs font-medium text-slate-500 mb-2">Key Talking Points</div>
                      <ul className="space-y-1.5">
                        {mod.keyPoints.map((kp, i) => (
                          <li key={i} className="text-sm text-slate-700 flex items-start gap-2.5 leading-snug">
                            <span className="w-1.5 h-1.5 rounded-xs bg-blue-700 mt-2 shrink-0" />
                            <span>{kp}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="md:col-span-3">
                      <div className="text-xs font-medium text-slate-500 mb-2">Audience Interaction</div>
                      <p className="text-sm text-slate-700 leading-snug">{mod.interactionPrompt}</p>
                    </div>
                    <div className="md:col-span-3">
                      <div className="text-xs font-medium text-slate-500 mb-2">Attendee Deliverable</div>
                      <p className="text-sm text-slate-700 leading-snug">{mod.deliverable}</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-600 mb-1">Module Title</label>
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Start Minute</label>
                      <input
                        type="number"
                        min={0}
                        max={240}
                        value={draft.startMinute}
                        onChange={(e) => setDraft({ ...draft, startMinute: Number(e.target.value) })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Duration (min)</label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={draft.durationMinutes}
                        onChange={(e) => setDraft({ ...draft, durationMinutes: Number(e.target.value) })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Learning Objective</label>
                    <textarea
                      rows={2}
                      value={draft.objective}
                      onChange={(e) => setDraft({ ...draft, objective: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Key Talking Points (one per line)
                    </label>
                    <textarea
                      rows={3}
                      value={draft.keyPoints.join('\n')}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          keyPoints: e.target.value
                            .split('\n')
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .slice(0, 10),
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Audience Interaction</label>
                      <input
                        type="text"
                        value={draft.interactionPrompt}
                        onChange={(e) => setDraft({ ...draft, interactionPrompt: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Deliverable</label>
                      <input
                        type="text"
                        value={draft.deliverable}
                        onChange={(e) => setDraft({ ...draft, deliverable: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setDraft(null);
                      }}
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
                      Save Module
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
