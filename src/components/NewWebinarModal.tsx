import React, { useState } from 'react';
import { Loader2, Plus, Trash2, X } from 'lucide-react';
import type { WebinarProject } from '../types';
import { WEBINAR_COVER_IMAGE } from '../data/flagshipWebinar';

interface NewWebinarModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (webinar: WebinarProject) => void;
  defaultAuthor?: string;
}

const DEFAULT_PILLARS = [
  'Core framework and why it matters right now.',
  'Comparing the key strategies or options side by side.',
  'Real numbers, costs, and ROI calculation walkthrough.',
  'Live step-by-step demonstration — (nothing hidden).',
  'Interactive Q&A session.',
];

export function NewWebinarModal({
  open,
  onClose,
  onCreated,
  defaultAuthor = 'Manjunath Kalburgi',
}: NewWebinarModalProps) {
  const [topic, setTopic] = useState('');
  const [author, setAuthor] = useState(defaultAuthor);
  const [audience, setAudience] = useState('Entrepreneurs, working professionals, and digital creators');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [tone, setTone] = useState('Transparent, practical, numbers-first');
  const [pillars, setPillars] = useState<string[]>(DEFAULT_PILLARS);
  const [newPillar, setNewPillar] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleAddPillar = () => {
    const trimmed = newPillar.trim();
    if (!trimmed || pillars.length >= 10) return;
    setPillars((prev) => [...prev, trimmed]);
    setNewPillar('');
  };

  const handleRemovePillar = (idx: number) => {
    setPillars((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (topic.trim().length < 3) {
      setError('Please enter a webinar topic (at least 3 characters).');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/webinar/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          author: author.trim() || 'Manjunath Kalburgi',
          audience: audience.trim(),
          durationMinutes,
          tone: tone.trim(),
          pillars: pillars.filter((p) => p.trim().length > 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate webinar package.');
      }

      const generated = data.webinar;
      const now = new Date().toISOString();
      const project: WebinarProject = {
        id: `local-${Date.now().toString(36)}`,
        ownerId: 'local',
        title: String(generated.title || topic.trim()),
        subtitle: String(generated.subtitle || ''),
        author: author.trim() || 'Manjunath Kalburgi',
        topic: topic.trim(),
        audience: audience.trim(),
        tone: tone.trim(),
        durationMinutes,
        status: 'draft',
        pillars: Array.isArray(generated.pillars) && generated.pillars.length > 0 ? generated.pillars : pillars,
        coverImage: WEBINAR_COVER_IMAGE,
        youtubeTitle: String(generated.youtubeTitle || generated.title || topic.trim()),
        youtubeDescription: String(generated.youtubeDescription || ''),
        youtubeTags: Array.isArray(generated.youtubeTags) ? generated.youtubeTags : [],
        linkedinTitle: String(generated.linkedinTitle || generated.title || topic.trim()),
        linkedinCopy: String(generated.linkedinCopy || ''),
        scheduledAt: '',
        publishedYoutubeUrl: '',
        publishedLinkedinUrl: '',
        roiDefaults: generated.roiDefaults || {
          monthlyTraffic: 10000,
          conversionRate: 2.0,
          offerPrice: 99,
          adSpend: 3000,
          fulfillmentCostPerUnit: 10,
          platformFeePercent: 4.5,
        },
        modules: (Array.isArray(generated.modules) ? generated.modules : []).map(
          (m: Record<string, unknown>, idx: number) => ({
            id: `mod-${Date.now().toString(36)}-${idx}`,
            order: idx,
            title: String(m.title || `Module ${idx + 1}`),
            startMinute: Number(m.startMinute) || 0,
            durationMinutes: Math.max(1, Number(m.durationMinutes) || 10),
            objective: String(m.objective || ''),
            keyPoints: Array.isArray(m.keyPoints) ? m.keyPoints.map(String) : [],
            interactionPrompt: String(m.interactionPrompt || ''),
            deliverable: String(m.deliverable || ''),
          })
        ),
        slides: (Array.isArray(generated.slides) ? generated.slides : []).map(
          (s: Record<string, unknown>, idx: number) => ({
            id: `sld-${Date.now().toString(36)}-${idx}`,
            order: idx,
            title: String(s.title || `Slide ${idx + 1}`),
            subtitle: String(s.subtitle || ''),
            layout: (s.layout || 'bullets') as WebinarProject['slides'][number]['layout'],
            bullets: Array.isArray(s.bullets) ? s.bullets.map(String) : [],
            speakerNotes: String(s.speakerNotes || ''),
            scriptText: String(s.scriptText || ''),
            timestampRange: String(s.timestampRange || '00:00 – 05:00'),
            durationMinutes: Math.max(1, Number(s.durationMinutes) || 5),
            cueNote: String(s.cueNote || ''),
            visualMetricLabel: String(s.visualMetricLabel || ''),
            visualMetricValue: String(s.visualMetricValue || ''),
          })
        ),
        recordings: [],
        createdAtIso: now,
        updatedAtIso: now,
        isDemo: false,
      };

      onCreated(project);
      setTopic('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-webinar-heading"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="new-webinar-heading" className="text-lg font-semibold font-display text-slate-900">
              Create New Webinar
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Generates a timed lesson plan, full spoken script, slide deck, and publishing copy.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleGenerate} className="overflow-y-auto studio-scroll p-6 space-y-5">
          <div>
            <label htmlFor="wb-topic" className="block text-sm font-medium text-slate-800 mb-1.5">
              Webinar Topic
            </label>
            <textarea
              id="wb-topic"
              required
              rows={2}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Launching a profitable digital consulting business from scratch with realistic ROI benchmarks"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="wb-author" className="block text-sm font-medium text-slate-800 mb-1.5">
                Host / Author Name
              </label>
              <input
                id="wb-author"
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="wb-duration" className="block text-sm font-medium text-slate-800 mb-1.5">
                Session Duration
              </label>
              <select
                id="wb-duration"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              >
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes (Recommended)</option>
                <option value={90}>90 minutes</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="wb-audience" className="block text-sm font-medium text-slate-800 mb-1.5">
                Target Audience
              </label>
              <input
                id="wb-audience"
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="wb-tone" className="block text-sm font-medium text-slate-800 mb-1.5">
                Delivery Style
              </label>
              <select
                id="wb-tone"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              >
                <option value="Transparent, practical, numbers-first">Transparent, practical, numbers-first</option>
                <option value="Executive, concise, analytical">Executive, concise, analytical</option>
                <option value="Warm, beginner-friendly, workshop-style">Warm, beginner-friendly, workshop-style</option>
                <option value="Story-driven keynote">Story-driven keynote</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-sm font-medium text-slate-800">
                Key Agenda Pillars ({pillars.length}/10)
              </label>
              <button
                type="button"
                onClick={() =>
                  setPillars([
                    'Different ways of generating income online and how to compare them.',
                    'Key pillars of building a successful digital business.',
                    'Understanding ROI and profit calculations.',
                    'Live dashboard demonstration — (nothing hidden).',
                    'Interactive Q&A session.',
                  ])
                }
                className="text-xs font-medium text-blue-700 hover:text-blue-900"
              >
                Use digital business template
              </button>
            </div>
            <div className="space-y-2 mb-2.5">
              {pillars.map((p, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-xs font-mono tabular-nums text-slate-400 w-5">{i + 1}.</span>
                  <input
                    type="text"
                    value={p}
                    onChange={(e) =>
                      setPillars((prev) => prev.map((item, idx) => (idx === i ? e.target.value : item)))
                    }
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemovePillar(i)}
                    className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                    aria-label="Remove pillar"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newPillar}
                onChange={(e) => setNewPillar(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddPillar();
                  }
                }}
                placeholder="Add another agenda item or takeaway"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={handleAddPillar}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Generating Webinar...' : `Generate ${durationMinutes}-Min Webinar`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
