import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Mic,
  MonitorUp,
  Pause,
  Play,
  RefreshCw,
  Save,
  Square,
  Video,
} from 'lucide-react';
import type { RecordingMeta, WebinarProject, WebinarStatus } from '../types';
import { SlideCanvas } from './SlideCanvas';
import { ChannelScriptsPanel } from './ChannelScriptsPanel';
import {
  buildChapterTimestamps,
  buildIcsInvite,
  slugifyFilename,
  triggerDownload,
} from '../utils/exports';
import { getRecordingBlobLocal } from '../utils/webinarStorage';

interface StudioPublishTabProps {
  webinar: WebinarProject;
  onSavePublishMeta: (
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
  ) => Promise<void> | void;
  onAddRecording: (rec: Omit<RecordingMeta, 'id' | 'createdAtIso'>, localBlob: Blob) => Promise<void> | void;
}

type CaptureMode = 'slides-cam' | 'screen-mic' | 'camera-mic';

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  const words = text.split(/\s+/);
  let line = '';
  let lines = 0;
  let curY = y;
  for (let i = 0; i < words.length; i++) {
    const testLine = line + (line ? ' ' : '') + words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
      lines++;
      if (lines >= maxLines - 1) break;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

export function StudioPublishTab({
  webinar,
  onSavePublishMeta,
  onAddRecording,
}: StudioPublishTabProps) {
  const slides = [...webinar.slides].sort((a, b) => a.order - b.order);
  const [slideIdx, setSlideIdx] = useState(0);
  const activeSlide = slides[Math.min(slideIdx, Math.max(0, slides.length - 1))];

  // Recording studio state
  const [mode, setMode] = useState<CaptureMode>('slides-cam');
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState<string>('');
  const [activeBlobUrlMap, setActiveBlobUrlMap] = useState<Record<string, string>>({});

  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const pipVideoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamsRef = useRef<MediaStream[]>([]);
  const rafRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeSlideRef = useRef(activeSlide);
  const slideIdxRef = useRef(slideIdx);

  activeSlideRef.current = activeSlide;
  slideIdxRef.current = slideIdx;

  // Publishing form state
  const [youtubeTitle, setYoutubeTitle] = useState(webinar.youtubeTitle);
  const [youtubeDescription, setYoutubeDescription] = useState(webinar.youtubeDescription);
  const [youtubeTagsText, setYoutubeTagsText] = useState(webinar.youtubeTags.join(', '));
  const [linkedinTitle, setLinkedinTitle] = useState(webinar.linkedinTitle);
  const [linkedinCopy, setLinkedinCopy] = useState(webinar.linkedinCopy);
  const [scheduledAt, setScheduledAt] = useState(webinar.scheduledAt);
  const [publishedYoutubeUrl, setPublishedYoutubeUrl] = useState(webinar.publishedYoutubeUrl);
  const [publishedLinkedinUrl, setPublishedLinkedinUrl] = useState(webinar.publishedLinkedinUrl);
  const [status, setStatus] = useState<WebinarStatus>(webinar.status);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync form when switching webinar
  useEffect(() => {
    setYoutubeTitle(webinar.youtubeTitle);
    setYoutubeDescription(webinar.youtubeDescription);
    setYoutubeTagsText(webinar.youtubeTags.join(', '));
    setLinkedinTitle(webinar.linkedinTitle);
    setLinkedinCopy(webinar.linkedinCopy);
    setScheduledAt(webinar.scheduledAt);
    setPublishedYoutubeUrl(webinar.publishedYoutubeUrl);
    setPublishedLinkedinUrl(webinar.publishedLinkedinUrl);
    setStatus(webinar.status);
  }, [webinar.id, webinar.status, webinar.youtubeTitle, webinar.youtubeDescription, webinar.linkedinTitle, webinar.linkedinCopy]);

  // Load any locally cached blobs for existing recording metadata
  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    (async () => {
      const map: Record<string, string> = {};
      for (const r of webinar.recordings) {
        if (r.localUrl) {
          map[r.id] = r.localUrl;
        } else {
          try {
            const blob = await getRecordingBlobLocal(r.id);
            if (blob && active) {
              const url = URL.createObjectURL(blob);
              urls.push(url);
              map[r.id] = url;
            }
          } catch {
            // ignore IDB read error
          }
        }
      }
      if (active) setActiveBlobUrlMap(map);
    })();
    return () => {
      active = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [webinar.recordings]);

  // Elapsed timer while recording
  useEffect(() => {
    if (!isRecording || isPaused) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording, isPaused]);

  const stopAllStreams = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamsRef.current.forEach((st) => st.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  };

  useEffect(() => {
    return () => {
      stopAllStreams();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setupMicMeter = (audioStream: MediaStream) => {
    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(audioStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const update = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setMicLevel(Math.min(100, Math.round((avg / 140) * 100)));
        if (streamsRef.current.length > 0) {
          requestAnimationFrame(update);
        }
      };
      requestAnimationFrame(update);
    } catch {
      // ignore if audio context unavailable
    }
  };

  const drawSlidesCanvasLoop = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderFrame = () => {
      const s = activeSlideRef.current;
      const w = canvas.width;
      const h = canvas.height;
      const isDark = s?.layout === 'cover' || s?.layout === 'cta';

      ctx.fillStyle = isDark ? '#0F172A' : '#FFFFFF';
      ctx.fillRect(0, 0, w, h);

      if (isDark) {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#0F172A');
        grad.addColorStop(1, '#1E3A8A');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      if (s) {
        ctx.fillStyle = isDark ? '#94A3B8' : '#64748B';
        ctx.font = '500 20px "Public Sans", sans-serif';
        ctx.fillText(webinar.author, 72, 64);
        ctx.textAlign = 'right';
        ctx.fillText(s.timestampRange || '', w - 72, 64);
        ctx.textAlign = 'left';

        ctx.fillStyle = isDark ? '#FFFFFF' : '#0F172A';
        ctx.font = '700 46px "Plus Jakarta Sans", sans-serif';
        let y = wrapText(ctx, s.title, 72, 160, w - 340, 56, 2);

        if (s.subtitle) {
          ctx.fillStyle = isDark ? '#CBD5E1' : '#475569';
          ctx.font = '400 24px "Public Sans", sans-serif';
          y = wrapText(ctx, s.subtitle, 72, y + 14, w - 340, 34, 2);
        }

        y += 28;
        ctx.font = '400 24px "Public Sans", sans-serif';
        for (const bullet of s.bullets.slice(0, 5)) {
          ctx.fillStyle = isDark ? '#60A5FA' : '#1D4ED8';
          ctx.fillRect(72, y - 14, 10, 10);
          ctx.fillStyle = isDark ? '#F1F5F9' : '#1E293B';
          y = wrapText(ctx, bullet, 96, y, w - 380, 32, 2) + 12;
        }

        ctx.fillStyle = isDark ? '#94A3B8' : '#64748B';
        ctx.font = '400 18px "Public Sans", sans-serif';
        ctx.fillText(webinar.title, 72, h - 42);
        ctx.textAlign = 'right';
        ctx.fillText(`${slideIdxRef.current + 1} / ${slides.length}`, w - 72, h - 42);
        ctx.textAlign = 'left';
      }

      // Corner PiP webcam if available
      const pip = pipVideoRef.current;
      if (pip && pip.readyState >= 2) {
        const pw = 236;
        const ph = 152;
        const px = w - pw - 40;
        const py = h - ph - 66;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, 12);
        ctx.clip();
        ctx.drawImage(pip, px, py, pw, ph);
        ctx.restore();
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.4)' : '#CBD5E1';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, 12);
        ctx.stroke();
      }

      rafRef.current = requestAnimationFrame(renderFrame);
    };

    rafRef.current = requestAnimationFrame(renderFrame);
  };

  const startRecording = async () => {
    setRecError(null);
    chunksRef.current = [];
    try {
      let combinedStream: MediaStream;

      if (mode === 'slides-cam') {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        streamsRef.current.push(audioStream);
        setupMicMeter(audioStream);

        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480 },
            audio: false,
          });
          streamsRef.current.push(camStream);
          if (pipVideoRef.current) {
            pipVideoRef.current.srcObject = camStream;
            await pipVideoRef.current.play().catch(() => {});
          }
        } catch {
          // Proceed gracefully with audio + slides only if no webcam available
        }

        drawSlidesCanvasLoop();
        const canvasStream = canvasRef.current!.captureStream(30);
        combinedStream = new MediaStream([
          ...canvasStream.getVideoTracks(),
          ...audioStream.getAudioTracks(),
        ]);
      } else if (mode === 'screen-mic') {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        streamsRef.current.push(screenStream, micStream);
        setupMicMeter(micStream);
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = screenStream;
          await liveVideoRef.current.play().catch(() => {});
        }
        combinedStream = new MediaStream([
          ...screenStream.getVideoTracks(),
          ...micStream.getAudioTracks(),
        ]);
      } else {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: 1280, height: 720 },
          audio: true,
        });
        streamsRef.current.push(camStream);
        setupMicMeter(camStream);
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = camStream;
          await liveVideoRef.current.play().catch(() => {});
        }
        combinedStream = camStream;
      }

      const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';

      const recorder = new MediaRecorder(combinedStream, { mimeType: preferredMime });
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      const startTime = Date.now();
      recorder.onstop = async () => {
        const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
        const blob = new Blob(chunksRef.current, { type: preferredMime });
        const url = URL.createObjectURL(blob);
        const filename = `${slugifyFilename(webinar.title)}-take-${webinar.recordings.length + 1}.webm`;
        setPreviewUrl(url);
        setPreviewName(filename);

        await onAddRecording(
          {
            title: `${webinar.title} — Take ${webinar.recordings.length + 1}`,
            durationSec,
            sizeBytes: blob.size,
            mimeType: preferredMime,
            mode,
            notes: `Recorded via StageDesk (${mode})`,
            localUrl: url,
          },
          blob
        );
        stopAllStreams();
      };

      recorder.start(1000);
      setElapsedSec(0);
      setIsRecording(true);
      setIsPaused(false);
    } catch (err) {
      stopAllStreams();
      setRecError(
        err instanceof Error
          ? `Could not access camera/mic/screen: ${err.message}. Check browser permissions.`
          : 'Permission denied while starting recording.'
      );
    }
  };

  const pauseOrResume = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (isPaused) {
      rec.resume();
      setIsPaused(false);
    } else {
      rec.pause();
      setIsPaused(true);
    }
  };

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    setIsRecording(false);
    setIsPaused(false);
    if (status === 'draft') setStatus('recorded');
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleSyncChapters = () => {
    const chapters = buildChapterTimestamps(webinar);
    const base = youtubeDescription.split('\nChapters:')[0].trim();
    setYoutubeDescription(`${base}\n\nChapters:\n${chapters}`);
  };

  const handleRegeneratePromo = async () => {
    setPromoLoading(true);
    setPromoError(null);
    try {
      const res = await fetch('/api/webinar/generate-promo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: webinar.title,
          author: webinar.author,
          topic: webinar.topic,
          pillars: webinar.pillars,
          scheduledAt,
          chapters: buildChapterTimestamps(webinar),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not regenerate publishing copy.');
      setYoutubeTitle(String(data.promo.youtubeTitle || youtubeTitle));
      setYoutubeDescription(String(data.promo.youtubeDescription || youtubeDescription));
      if (Array.isArray(data.promo.youtubeTags)) {
        setYoutubeTagsText(data.promo.youtubeTags.join(', '));
      }
      setLinkedinTitle(String(data.promo.linkedinTitle || linkedinTitle));
      setLinkedinCopy(String(data.promo.linkedinCopy || linkedinCopy));
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setPromoLoading(false);
    }
  };

  const handleSavePublish = async (overrideStatus?: WebinarStatus) => {
    const nextStatus = overrideStatus || status;
    setStatus(nextStatus);
    await onSavePublishMeta({
      status: nextStatus,
      youtubeTitle,
      youtubeDescription,
      youtubeTags: youtubeTagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 15),
      linkedinTitle,
      linkedinCopy,
      scheduledAt,
      publishedYoutubeUrl,
      publishedLinkedinUrl,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="space-y-8">
      {/* Hidden recording helpers */}
      <video ref={pipVideoRef} muted playsInline className="hidden" />
      <canvas ref={canvasRef} width={1280} height={720} className="hidden" />

      {/* Section 1: In-Browser Recording Studio */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold font-display text-slate-900">
              Recording Studio
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Record slides with webcam and microphone, screen share, or camera only — exports straight to WebM video.
            </p>
          </div>

          {/* Mode Selector */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'slides-cam' as CaptureMode, label: 'Slides + Cam', icon: Video },
              { id: 'screen-mic' as CaptureMode, label: 'Screen + Mic', icon: MonitorUp },
              { id: 'camera-mic' as CaptureMode, label: 'Camera Only', icon: Mic },
            ].map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isRecording}
                  onClick={() => setMode(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    mode === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 disabled:opacity-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {recError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {recError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Live Stage / Preview */}
          <div className="lg:col-span-8 space-y-3">
            {mode !== 'slides-cam' && isRecording ? (
              <div className="aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-200">
                <video ref={liveVideoRef} muted playsInline className="w-full h-full object-contain" />
              </div>
            ) : activeSlide ? (
              <SlideCanvas
                slide={activeSlide}
                slideNumber={slideIdx + 1}
                totalSlides={slides.length}
                webinarTitle={webinar.title}
                author={webinar.author}
                coverImage={webinar.coverImage}
              />
            ) : null}

            {/* Recorder Transport Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
              <div className="flex items-center gap-2.5">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startRecording}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-white" />
                    Start Recording
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={pauseOrResume}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                      {isPaused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      Stop & Save
                    </button>
                  </>
                )}

                <span className="font-mono tabular-nums text-sm text-slate-700 ml-1">
                  {formatTimer(elapsedSec)} / {webinar.durationMinutes}:00
                </span>
                {isRecording && !isPaused && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                    <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                    REC
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                {isRecording && (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Mic className="w-3.5 h-3.5" />
                    <div className="w-20 h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-75"
                        style={{ width: `${micLevel}%` }}
                      />
                    </div>
                  </div>
                )}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={slideIdx === 0}
                    onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                    className="p-1.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                    aria-label="Previous slide"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={slideIdx >= slides.length - 1}
                    onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                    className="p-1.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                    aria-label="Next slide"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Synced Mini Teleprompter */}
          <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col max-h-[440px]">
            <div className="flex items-center justify-between text-xs text-slate-500 pb-3 border-b border-slate-200">
              <span className="font-semibold text-slate-800">Slide {slideIdx + 1} Script Cue</span>
              <span className="font-mono tabular-nums">{activeSlide?.timestampRange}</span>
            </div>
            <div className="overflow-y-auto studio-scroll pt-3 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
              {activeSlide?.scriptText || 'No script for this slide.'}
            </div>
          </div>
        </div>

        {/* Latest Recording Preview & Saved Takes */}
        {(previewUrl || webinar.recordings.length > 0) && (
          <div className="pt-4 border-t border-slate-200 space-y-4">
            {previewUrl && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Latest Recording Ready</div>
                    <div className="text-xs text-slate-500">{previewName}</div>
                  </div>
                  <a
                    href={previewUrl}
                    download={previewName}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Video (.webm)
                  </a>
                </div>
                <video src={previewUrl} controls className="w-full max-h-[340px] rounded-lg bg-slate-950" />
              </div>
            )}

            {webinar.recordings.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500">Saved Recording Takes</div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {webinar.recordings.map((r) => {
                    const blobUrl = activeBlobUrlMap[r.id];
                    return (
                      <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                        <div>
                          <div className="font-medium text-slate-900">{r.title}</div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                            {formatTimer(r.durationSec)} · {(r.sizeBytes / (1024 * 1024)).toFixed(1)} MB · {r.mode}
                          </div>
                        </div>
                        {blobUrl ? (
                          <a
                            href={blobUrl}
                            download={`${slugifyFilename(r.title)}.webm`}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">Metadata synced (video stored in original browser)</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 2: YouTube & LinkedIn Event Publishing Hub */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-xl font-semibold font-display text-slate-900">
              Publish to YouTube & LinkedIn Events
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Prepare metadata, chapters, event schedule, and copy-paste announcements for YouTube Live/Upload and LinkedIn Events.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
            <button
              type="button"
              disabled={promoLoading}
              onClick={handleRegeneratePromo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {promoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Regenerate Copy
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  buildIcsInvite({
                    ...webinar,
                    scheduledAt,
                    publishedYoutubeUrl,
                    publishedLinkedinUrl,
                  }),
                  `${slugifyFilename(webinar.title)}.ics`,
                  'text/calendar;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Calendar className="w-3.5 h-3.5" />
              Calendar Invite (.ics)
            </button>
            <button
              type="button"
              onClick={() => handleSavePublish()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              Save Publishing Kit
            </button>
          </div>
        </div>

        {promoError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {promoError}
          </div>
        )}

        {/* Schedule & Status Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="pub-status" className="block text-xs font-medium text-slate-600 mb-1">
              Event Status
            </label>
            <select
              id="pub-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as WebinarStatus)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-600"
            >
              <option value="draft">Draft</option>
              <option value="recorded">Recorded</option>
              <option value="scheduled">Scheduled</option>
              <option value="published">Published</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="pub-date" className="block text-xs font-medium text-slate-600 mb-1">
              Event Date & Time
            </label>
            <input
              id="pub-date"
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
          {/* YouTube Panel */}
          <div className="border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold font-display text-slate-900">
                YouTube Live / Video Upload
              </h3>
              <a
                href="https://studio.youtube.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900"
              >
                Open YouTube Studio
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-600">Video Title</label>
                <button
                  type="button"
                  onClick={() => handleCopy('yt-title', youtubeTitle)}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                >
                  {copiedKey === 'yt-title' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === 'yt-title' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <input
                type="text"
                value={youtubeTitle}
                onChange={(e) => setYoutubeTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-600">Description & Chapters</label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleSyncChapters}
                    className="text-xs text-blue-700 hover:text-blue-900"
                  >
                    Sync Chapters
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy('yt-desc', youtubeDescription)}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                  >
                    {copiedKey === 'yt-desc' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === 'yt-desc' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <textarea
                rows={8}
                value={youtubeDescription}
                onChange={(e) => setYoutubeDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-relaxed font-mono focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">SEO Tags (comma-separated)</label>
              <input
                type="text"
                value={youtubeTagsText}
                onChange={(e) => setYoutubeTagsText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Published YouTube URL</label>
              <input
                type="url"
                value={publishedYoutubeUrl}
                onChange={(e) => setPublishedYoutubeUrl(e.target.value)}
                placeholder="https://youtube.com/live/..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* LinkedIn Panel */}
          <div className="border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold font-display text-slate-900">
                LinkedIn Event & Post
              </h3>
              <a
                href="https://www.linkedin.com/events/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900"
              >
                Open LinkedIn Events
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-600">Event Name</label>
                <button
                  type="button"
                  onClick={() => handleCopy('li-title', linkedinTitle)}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                >
                  {copiedKey === 'li-title' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === 'li-title' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <input
                type="text"
                value={linkedinTitle}
                onChange={(e) => setLinkedinTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-600">Announcement Post Copy</label>
                <button
                  type="button"
                  onClick={() => handleCopy('li-copy', linkedinCopy)}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                >
                  {copiedKey === 'li-copy' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === 'li-copy' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <textarea
                rows={10}
                value={linkedinCopy}
                onChange={(e) => setLinkedinCopy(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">LinkedIn Event RSVP URL</label>
              <input
                type="url"
                value={publishedLinkedinUrl}
                onChange={(e) => setPublishedLinkedinUrl(e.target.value)}
                placeholder="https://www.linkedin.com/events/..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Multi-Channel Connections & Automation Scripts */}
      <ChannelScriptsPanel
        webinar={webinar}
        currentYoutubeTitle={youtubeTitle}
        currentYoutubeDescription={youtubeDescription}
        currentLinkedinTitle={linkedinTitle}
        currentLinkedinCopy={linkedinCopy}
        currentScheduledAt={scheduledAt}
        currentYoutubeUrl={publishedYoutubeUrl}
        currentLinkedinUrl={publishedLinkedinUrl}
      />
    </div>
  );
}
