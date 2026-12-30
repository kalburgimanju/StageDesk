import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  Presentation,
  Radio,
  TrendingUp,
} from 'lucide-react';
import type { StudioTab, WebinarProject } from '../types';
import { HOST_PORTRAIT_IMAGE, WEBINAR_COVER_IMAGE } from '../data/flagshipWebinar';

interface OverviewTabProps {
  webinar: WebinarProject;
  onNavigate: (tab: StudioTab) => void;
  onOpenNew: () => void;
}

export function OverviewTab({ webinar, onNavigate, onOpenNew }: OverviewTabProps) {
  const [coverFailed, setCoverFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const totalWords = webinar.slides.reduce(
    (sum, s) => sum + (s.scriptText ? s.scriptText.trim().split(/\s+/).length : 0),
    0
  );
  const isFlagshipManjunath = webinar.author.toLowerCase().includes('manjunath');

  return (
    <div className="space-y-8">
      {/* Hero Cover + Host Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[290px] flex flex-col justify-end">
          {!coverFailed ? (
            <img
              src={webinar.coverImage || WEBINAR_COVER_IMAGE}
              alt={`${webinar.title} webinar backdrop`}
              referrerPolicy="no-referrer"
              onError={() => setCoverFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-800" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/20" />
          <div className="relative p-7 sm:p-9 space-y-3">
            <div className="text-xs font-medium text-blue-200 tracking-wide">
              <span>{webinar.durationMinutes}-Minute Live Masterclass</span>
              <span className="mx-2 text-slate-400" aria-hidden="true">·</span>
              <span className="capitalize">{webinar.status}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold font-display text-white leading-tight text-balance max-w-2xl">
              {webinar.title}
            </h1>
            <p className="text-sm sm:text-base text-slate-200 max-w-2xl leading-relaxed">
              {webinar.subtitle}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-900 bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Radio className="w-4 h-4 text-red-600" />
                Open Recording Studio
              </button>
              <button
                type="button"
                onClick={() => onNavigate('live-demo')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Launch Live ROI Demo
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Host Card */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500 mb-4">Presenter & Author</div>
            <div className="flex items-center gap-4 mb-5">
              {isFlagshipManjunath && !avatarFailed ? (
                <img
                  src={HOST_PORTRAIT_IMAGE}
                  alt={webinar.author}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-16 h-16 rounded-full object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-slate-900 text-white flex items-center justify-center font-display text-lg font-semibold shrink-0">
                  {webinar.author
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')
                    .toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-lg font-semibold font-display text-slate-900 truncate">
                  {webinar.author}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Digital Business Strategist & Host
                </div>
              </div>
            </div>
            <div className="space-y-3 text-sm text-slate-600 border-t border-slate-100 pt-4">
              <div>
                <div className="text-xs text-slate-500">Target Audience</div>
                <div className="text-slate-800 mt-0.5 leading-snug">{webinar.audience}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Delivery Style</div>
                <div className="text-slate-800 mt-0.5">{webinar.tone}</div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenNew}
            className="mt-6 w-full px-4 py-2 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
          >
            Build Another Webinar Topic
          </button>
        </div>
      </div>

      {/* Full-Width 4-Column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">Runtime Target</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {webinar.durationMinutes} min
          </div>
          <div className="text-xs text-slate-500 mt-1">Structured pacing</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Lesson Modules</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {webinar.modules.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">Timed teaching blocks</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Presentation Deck</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {webinar.slides.length} slides
          </div>
          <div className="text-xs text-slate-500 mt-1">Exportable to HTML</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Spoken Script</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {totalWords.toLocaleString()} words
          </div>
          <div className="text-xs text-slate-500 mt-1">Teleprompter ready</div>
        </div>
      </div>

      {/* Core Webinar Pillars + Quick Jump Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold font-display text-slate-900">
              Webinar Agenda Pillars
            </h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {webinar.pillars.length} items
            </span>
          </div>
          <ul className="divide-y divide-slate-100">
            {webinar.pillars.map((pillar, i) => (
              <li key={i} className="flex items-start gap-3 py-3.5 first:pt-1 last:pb-1">
                <span className="w-5 h-5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0 mt-0.5">
                  <Check className="w-3.5 h-3.5" />
                </span>
                <span className="text-sm sm:text-[15px] text-slate-800 leading-relaxed">
                  {pillar}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold font-display text-slate-900 mb-4">
              Production Workflow
            </h2>
            <div className="space-y-2">
              {[
                {
                  tab: 'lesson-plan' as StudioTab,
                  icon: BookOpen,
                  title: 'Review Lesson Plan',
                  meta: `${webinar.modules.length} timed segments · objectives & polls`,
                },
                {
                  tab: 'script' as StudioTab,
                  icon: FileText,
                  title: 'Read 60-Minute Script',
                  meta: 'Edit dialogue & launch teleprompter view',
                },
                {
                  tab: 'slides' as StudioTab,
                  icon: Presentation,
                  title: 'Present Slide Deck',
                  meta: `${webinar.slides.length} slides · fullscreen & HTML export`,
                },
                {
                  tab: 'live-demo' as StudioTab,
                  icon: TrendingUp,
                  title: 'Live ROI & Income Demo',
                  meta: 'Compare models & adjust real numbers live',
                },
                {
                  tab: 'studio' as StudioTab,
                  icon: Radio,
                  title: 'Record & Publish Event',
                  meta: 'Capture video + YouTube & LinkedIn kit',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.tab}
                    type="button"
                    onClick={() => onNavigate(item.tab)}
                    className="w-full flex items-center gap-3.5 p-3 rounded-lg border border-transparent hover:border-slate-200 hover:bg-slate-50 text-left transition-colors group"
                  >
                    <Icon className="w-4 h-4 text-blue-700 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-900">{item.title}</div>
                      <div className="text-xs text-slate-500 truncate">{item.meta}</div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-slate-600 transition-colors shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
