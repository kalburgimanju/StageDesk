import React, { useState } from 'react';
import { BarChart3, Check, HelpCircle } from 'lucide-react';
import type { SlideItem } from '../types';
import { WEBINAR_COVER_IMAGE } from '../data/flagshipWebinar';

interface SlideCanvasProps {
  slide: SlideItem;
  slideNumber: number;
  totalSlides: number;
  webinarTitle: string;
  author: string;
  coverImage?: string;
  compact?: boolean;
}

export function SlideCanvas({
  slide,
  slideNumber,
  totalSlides,
  webinarTitle,
  author,
  coverImage,
  compact = false,
}: SlideCanvasProps) {
  const [imgErr, setImgErr] = useState(false);

  const isCover = slide.layout === 'cover';
  const isFormula = slide.layout === 'formula';
  const isPillars = slide.layout === 'pillars';
  const isComparison = slide.layout === 'comparison';
  const isLiveDemo = slide.layout === 'live-demo';
  const isQa = slide.layout === 'qa';
  const isCta = slide.layout === 'cta';

  return (
    <div
      className={`relative w-full aspect-video rounded-xl overflow-hidden flex flex-col justify-between select-none ${
        isCover || isCta
          ? 'bg-slate-900 text-white'
          : 'bg-white text-slate-900 border border-slate-200'
      } ${compact ? 'p-4' : 'p-6 sm:p-10 lg:p-12'}`}
    >
      {isCover && !imgErr && (
        <>
          <img
            src={coverImage || WEBINAR_COVER_IMAGE}
            alt="Slide backdrop"
            referrerPolicy="no-referrer"
            onError={() => setImgErr(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-70"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-slate-950/90 via-slate-900/75 to-blue-950/80" />
        </>
      )}

      {isCta && (
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950" />
      )}

      {/* Top Meta Line */}
      <div
        className={`relative flex items-center justify-between ${
          compact ? 'text-[9px]' : 'text-xs'
        } ${isCover || isCta ? 'text-slate-300' : 'text-slate-500'}`}
      >
        <span className="truncate font-medium">{author}</span>
        <span className="font-mono tabular-nums shrink-0">{slide.timestampRange}</span>
      </div>

      {/* Main Content Area */}
      <div className="relative my-auto py-2">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 sm:gap-6">
          <div className="flex-1 min-w-0">
            <h3
              className={`font-display font-bold tracking-tight text-balance leading-[1.12] ${
                compact
                  ? 'text-xs line-clamp-2'
                  : isCover
                  ? 'text-2xl sm:text-4xl lg:text-[42px]'
                  : 'text-xl sm:text-3xl lg:text-[34px]'
              }`}
            >
              {slide.title}
            </h3>

            {slide.subtitle && !compact && (
              <p
                className={`mt-2 sm:mt-3 max-w-2xl leading-snug ${
                  isCover || isCta ? 'text-slate-200' : 'text-slate-600'
                } text-sm sm:text-base`}
              >
                {slide.subtitle}
              </p>
            )}

            {!compact && slide.bullets.length > 0 && (
              <ul
                className={`mt-4 sm:mt-6 ${
                  isComparison
                    ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
                    : isFormula
                    ? 'space-y-2.5 font-mono text-sm sm:text-[15px]'
                    : 'space-y-2 sm:space-y-3'
                }`}
              >
                {slide.bullets.map((b, i) => (
                  <li
                    key={i}
                    className={`flex items-start gap-2.5 leading-snug ${
                      isComparison
                        ? 'bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-800'
                        : isFormula
                        ? 'bg-slate-50 border border-slate-200 rounded-lg px-4 py-2 text-slate-900'
                        : isCover || isCta
                        ? 'text-sm sm:text-base text-slate-100'
                        : 'text-sm sm:text-base text-slate-800'
                    }`}
                  >
                    {isPillars || isCta ? (
                      <Check
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          isCta ? 'text-emerald-400' : 'text-emerald-600'
                        }`}
                      />
                    ) : isQa ? (
                      <HelpCircle className="w-4 h-4 mt-0.5 text-blue-700 shrink-0" />
                    ) : isLiveDemo ? (
                      <BarChart3 className="w-4 h-4 mt-0.5 text-blue-700 shrink-0" />
                    ) : !isComparison && !isFormula ? (
                      <span
                        className={`w-2 h-2 rounded-xs mt-2 shrink-0 ${
                          isCover ? 'bg-blue-400' : 'bg-blue-700'
                        }`}
                      />
                    ) : null}
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Side Metric / Formula Callout */}
          {!compact && slide.visualMetricValue && !isComparison && (
            <div
              className={`shrink-0 rounded-xl px-5 py-4 min-w-[180px] border ${
                isCover || isCta
                  ? 'bg-white/10 border-white/20 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            >
              <div
                className={`text-xs mb-1 ${
                  isCover || isCta ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {slide.visualMetricLabel || 'Key Highlight'}
              </div>
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums">
                {slide.visualMetricValue}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Footer Line */}
      <div
        className={`relative flex items-center justify-between gap-4 ${
          compact ? 'text-[9px]' : 'text-xs'
        } ${isCover || isCta ? 'text-slate-300' : 'text-slate-500'}`}
      >
        <span className="truncate">{webinarTitle}</span>
        <span className="font-mono tabular-nums shrink-0">
          {slideNumber} / {totalSlides}
        </span>
      </div>
    </div>
  );
}
