import type { WebinarProject } from '../types';

export function buildChapterTimestamps(webinar: WebinarProject): string {
  return webinar.modules
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((m) => {
      const mins = String(Math.floor(m.startMinute)).padStart(2, '0');
      return `${mins}:00 ${m.title}`;
    })
    .join('\n');
}

export function buildLessonPlanMarkdown(webinar: WebinarProject): string {
  const lines: string[] = [
    `# ${webinar.title}`,
    `**Host / Author:** ${webinar.author}`,
    `**Duration:** ${webinar.durationMinutes} minutes`,
    `**Target Audience:** ${webinar.audience}`,
    `**Topic:** ${webinar.topic}`,
    '',
    '## Key Agenda Pillars',
    ...webinar.pillars.map((p) => `- ${p}`),
    '',
    '## Minute-by-Minute Lesson Plan',
    '',
  ];

  const sorted = [...webinar.modules].sort((a, b) => a.order - b.order);
  for (const mod of sorted) {
    const end = mod.startMinute + mod.durationMinutes;
    lines.push(`### ${String(mod.startMinute).padStart(2, '0')}:00 – ${String(end).padStart(2, '0')}:00 | ${mod.title} (${mod.durationMinutes} min)`);
    lines.push(`**Learning Objective:** ${mod.objective}`);
    lines.push('');
    lines.push('**Key Talking Points:**');
    for (const kp of mod.keyPoints) lines.push(`- ${kp}`);
    lines.push('');
    lines.push(`**Audience Interaction:** ${mod.interactionPrompt}`);
    lines.push(`**Takeaway / Deliverable:** ${mod.deliverable}`);
    lines.push('');
  }

  return lines.join('\n');
}

export function buildFullScriptMarkdown(webinar: WebinarProject): string {
  const lines: string[] = [
    `# ${webinar.title} — ${webinar.durationMinutes}-Minute Spoken Script`,
    `**Host / Author:** ${webinar.author}`,
    `**Total Slides:** ${webinar.slides.length}`,
    '',
    '---',
    '',
  ];

  const sorted = [...webinar.slides].sort((a, b) => a.order - b.order);
  for (const slide of sorted) {
    lines.push(`## Slide ${slide.order + 1}: ${slide.title}`);
    lines.push(`*${slide.timestampRange} · ${slide.durationMinutes} min · Layout: ${slide.layout}*`);
    if (slide.cueNote) lines.push(`> **Stage Cue:** ${slide.cueNote}`);
    lines.push('');
    lines.push(slide.scriptText);
    lines.push('');
    if (slide.speakerNotes) {
      lines.push(`*Speaker Note: ${slide.speakerNotes}*`);
      lines.push('');
    }
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildStandaloneDeckHtml(webinar: WebinarProject): string {
  const slidesJson = JSON.stringify(
    [...webinar.slides]
      .sort((a, b) => a.order - b.order)
      .map((s) => ({
        title: s.title,
        subtitle: s.subtitle,
        layout: s.layout,
        bullets: s.bullets,
        timestampRange: s.timestampRange,
        cueNote: s.cueNote,
        visualMetricLabel: s.visualMetricLabel,
        visualMetricValue: s.visualMetricValue,
        speakerNotes: s.speakerNotes,
      }))
  ).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(webinar.title)} — Presentation Deck</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0F172A; color: #F8FAFC; min-height: 100vh; display: flex; flex-direction: column; }
  .stage { flex: 1; display: flex; align-items: center; justify-content: center; padding: 32px; }
  .slide { width: 100%; max-width: 1080px; aspect-ratio: 16 / 9; background: #FFFFFF; color: #0F172A; border-radius: 12px; padding: 56px 64px; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 24px 64px rgba(0,0,0,0.4); }
  .slide.cover { background: linear-gradient(135deg, #0F172A 0%, #1E3A8A 100%); color: #FFFFFF; }
  .meta { font-size: 13px; letter-spacing: 0.04em; color: #64748B; display: flex; justify-content: space-between; }
  .cover .meta { color: #CBD5E1; }
  h1 { font-size: 40px; line-height: 1.15; letter-spacing: -0.02em; margin-bottom: 14px; }
  .subtitle { font-size: 20px; color: #475569; max-width: 780px; line-height: 1.45; }
  .cover .subtitle { color: #E2E8F0; }
  ul { list-style: none; margin-top: 28px; display: grid; gap: 14px; }
  li { font-size: 20px; line-height: 1.45; padding-left: 24px; position: relative; color: #1E293B; }
  li::before { content: ""; position: absolute; left: 0; top: 11px; width: 8px; height: 8px; border-radius: 2px; background: #1D4ED8; }
  .cover li { color: #F1F5F9; }
  .cover li::before { background: #60A5FA; }
  .metric { margin-top: 20px; padding: 18px 24px; border: 1px solid #CBD5E1; border-radius: 8px; background: #F8FAFC; display: inline-block; }
  .cover .metric { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.2); }
  .metric-label { font-size: 12px; color: #64748B; margin-bottom: 4px; }
  .cover .metric-label { color: #CBD5E1; }
  .metric-val { font-size: 24px; font-weight: 700; font-family: ui-monospace, SFMono-Regular, monospace; }
  .controls { display: flex; align-items: center; justify-content: space-between; padding: 16px 32px; background: #020617; border-top: 1px solid #1E293B; font-size: 14px; }
  button { background: #1D4ED8; color: #FFF; border: none; padding: 10px 18px; border-radius: 6px; font-weight: 600; cursor: pointer; }
  button:disabled { opacity: 0.4; cursor: not-allowed; }
  .notes { color: #94A3B8; font-size: 13px; max-width: 60%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
</head>
<body>
<div class="stage"><div id="slide" class="slide"></div></div>
<div class="controls">
  <div style="display:flex; gap:10px; align-items:center;">
    <button id="prev">Previous</button>
    <button id="next">Next</button>
    <span id="counter" style="font-family: ui-monospace, monospace; color: #CBD5E1;"></span>
  </div>
  <div id="notes" class="notes"></div>
</div>
<script>
const slides = ${slidesJson};
const author = ${JSON.stringify(webinar.author)};
let idx = 0;
function render() {
  const s = slides[idx];
  const el = document.getElementById('slide');
  el.className = 'slide' + (s.layout === 'cover' ? ' cover' : '');
  const bullets = (s.bullets || []).map(b => '<li>' + b.replace(/</g, '&lt;') + '</li>').join('');
  const metric = s.visualMetricValue ? '<div class="metric"><div class="metric-label">' + (s.visualMetricLabel || '').replace(/</g, '&lt;') + '</div><div class="metric-val">' + s.visualMetricValue.replace(/</g, '&lt;') + '</div></div>' : '';
  el.innerHTML =
    '<div class="meta"><span>' + author.replace(/</g, '&lt;') + '</span><span>' + (s.timestampRange || '').replace(/</g, '&lt;') + '</span></div>' +
    '<div><h1>' + s.title.replace(/</g, '&lt;') + '</h1><div class="subtitle">' + (s.subtitle || '').replace(/</g, '&lt;') + '</div>' + (bullets ? '<ul>' + bullets + '</ul>' : '') + metric + '</div>' +
    '<div class="meta"><span>${escapeHtml(webinar.title)}</span><span>Slide ' + (idx + 1) + ' of ' + slides.length + '</span></div>';
  document.getElementById('counter').textContent = (idx + 1) + ' / ' + slides.length;
  document.getElementById('notes').textContent = s.speakerNotes || '';
  document.getElementById('prev').disabled = idx === 0;
  document.getElementById('next').disabled = idx === slides.length - 1;
}
document.getElementById('prev').onclick = () => { if (idx > 0) { idx--; render(); } };
document.getElementById('next').onclick = () => { if (idx < slides.length - 1) { idx++; render(); } };
window.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight' || e.key === ' ') { if (idx < slides.length - 1) { idx++; render(); } }
  if (e.key === 'ArrowLeft') { if (idx > 0) { idx--; render(); } }
});
render();
</script>
</body>
</html>`;
}

export function buildIcsInvite(webinar: WebinarProject): string {
  const start = webinar.scheduledAt ? new Date(webinar.scheduledAt) : new Date(Date.now() + 86400000 * 3);
  const validStart = Number.isNaN(start.getTime()) ? new Date(Date.now() + 86400000 * 3) : start;
  const end = new Date(validStart.getTime() + webinar.durationMinutes * 60000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const desc = [
    `Host: ${webinar.author}`,
    webinar.subtitle,
    '',
    'Key Agenda:',
    ...webinar.pillars.map((p) => `- ${p}`),
    webinar.publishedYoutubeUrl ? `\nYouTube: ${webinar.publishedYoutubeUrl}` : '',
    webinar.publishedLinkedinUrl ? `LinkedIn Event: ${webinar.publishedLinkedinUrl}` : '',
  ]
    .join('\\n')
    .replace(/\r?\n/g, '\\n');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//StageDesk//Webinar Studio//EN',
    'BEGIN:VEVENT',
    `UID:${webinar.id}@stagedesk.app`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(validStart)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${webinar.title}`,
    `DESCRIPTION:${desc}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slugifyFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'webinar'
  );
}
