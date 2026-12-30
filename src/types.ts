export type WebinarStatus = 'draft' | 'recorded' | 'scheduled' | 'published';

export type SlideLayout =
  | 'cover'
  | 'bullets'
  | 'comparison'
  | 'formula'
  | 'live-demo'
  | 'pillars'
  | 'qa'
  | 'cta';

export interface RoiDefaults {
  monthlyTraffic: number;
  conversionRate: number;
  offerPrice: number;
  adSpend: number;
  fulfillmentCostPerUnit: number;
  platformFeePercent: number;
}

export interface LessonModule {
  id: string;
  order: number;
  title: string;
  startMinute: number;
  durationMinutes: number;
  objective: string;
  keyPoints: string[];
  interactionPrompt: string;
  deliverable: string;
}

export interface SlideItem {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  layout: SlideLayout;
  bullets: string[];
  speakerNotes: string;
  scriptText: string;
  timestampRange: string;
  durationMinutes: number;
  cueNote: string;
  visualMetricLabel: string;
  visualMetricValue: string;
}

export interface RecordingMeta {
  id: string;
  title: string;
  durationSec: number;
  sizeBytes: number;
  mimeType: string;
  mode: string;
  notes: string;
  createdAtIso: string;
  localUrl?: string;
}

export interface WebinarProject {
  id: string;
  ownerId: string;
  title: string;
  subtitle: string;
  author: string;
  topic: string;
  audience: string;
  tone: string;
  durationMinutes: number;
  status: WebinarStatus;
  pillars: string[];
  coverImage?: string;
  youtubeTitle: string;
  youtubeDescription: string;
  youtubeTags: string[];
  linkedinTitle: string;
  linkedinCopy: string;
  scheduledAt: string;
  publishedYoutubeUrl: string;
  publishedLinkedinUrl: string;
  roiDefaults: RoiDefaults;
  modules: LessonModule[];
  slides: SlideItem[];
  recordings: RecordingMeta[];
  createdAtIso: string;
  updatedAtIso: string;
  isDemo?: boolean;
}

export interface IncomeModel {
  id: string;
  name: string;
  startupCost: string;
  timeToFirstDollar: string;
  grossMarginPct: number;
  scalabilityScore: number;
  effortLevel: 'Low' | 'Moderate' | 'High';
  bestFor: string;
  keyRisk: string;
  monthlyPotentialLow: number;
  monthlyPotentialHigh: number;
}

export type StudioTab = 'overview' | 'lesson-plan' | 'script' | 'slides' | 'live-demo' | 'studio';
