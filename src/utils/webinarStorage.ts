import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { LessonModule, RecordingMeta, SlideItem, WebinarProject, WebinarStatus } from '../types';

function clampStr(v: unknown, max: number): string {
  return (typeof v === 'string' ? v : '').trim().slice(0, max);
}

function clampList(arr: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    .map((x) => x.trim().slice(0, maxLen))
    .slice(0, maxItems);
}

function safeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function tsToIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function upsertUserProfile(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const payload: Record<string, unknown> = {
      uid: user.uid,
      displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Creator', 120),
      email: clampStr(user.email || 'user@example.com', 200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL) {
      payload.photoURL = clampStr(user.photoURL, 500);
    }
    await setDoc(ref, payload, { merge: false }).catch(async () => {
      const updatePayload: Record<string, unknown> = {
        displayName: payload.displayName,
        email: payload.email,
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) updatePayload.photoURL = payload.photoURL;
      await updateDoc(ref, updatePayload);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserWebinars(ownerId: string): Promise<WebinarProject[]> {
  const path = 'webinars';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      limit(30)
    );
    const snap = await getDocs(q);
    const projects: WebinarProject[] = [];

    for (const d of snap.docs) {
      const data = d.data();
      const [modSnap, slideSnap, recSnap] = await Promise.all([
        getDocs(query(collection(db, `webinars/${d.id}/modules`), orderBy('order', 'asc'), limit(50))),
        getDocs(query(collection(db, `webinars/${d.id}/slides`), orderBy('order', 'asc'), limit(100))),
        getDocs(query(collection(db, `webinars/${d.id}/recordings`), orderBy('createdAt', 'desc'), limit(30))),
      ]);

      const modules: LessonModule[] = modSnap.docs.map((m) => {
        const md = m.data();
        return {
          id: m.id,
          order: Number(md.order) || 0,
          title: String(md.title || ''),
          startMinute: Number(md.startMinute) || 0,
          durationMinutes: Number(md.durationMinutes) || 5,
          objective: String(md.objective || ''),
          keyPoints: Array.isArray(md.keyPoints) ? md.keyPoints.map(String) : [],
          interactionPrompt: String(md.interactionPrompt || ''),
          deliverable: String(md.deliverable || ''),
        };
      });

      const slides: SlideItem[] = slideSnap.docs.map((s) => {
        const sd = s.data();
        return {
          id: s.id,
          order: Number(sd.order) || 0,
          title: String(sd.title || ''),
          subtitle: String(sd.subtitle || ''),
          layout: (sd.layout || 'bullets') as SlideItem['layout'],
          bullets: Array.isArray(sd.bullets) ? sd.bullets.map(String) : [],
          speakerNotes: String(sd.speakerNotes || ''),
          scriptText: String(sd.scriptText || ''),
          timestampRange: String(sd.timestampRange || '00:00 – 05:00'),
          durationMinutes: Number(sd.durationMinutes) || 5,
          cueNote: String(sd.cueNote || ''),
          visualMetricLabel: String(sd.visualMetricLabel || ''),
          visualMetricValue: String(sd.visualMetricValue || ''),
        };
      });

      const recordings: RecordingMeta[] = recSnap.docs.map((r) => {
        const rd = r.data();
        return {
          id: r.id,
          title: String(rd.title || 'Recording'),
          durationSec: Number(rd.durationSec) || 0,
          sizeBytes: Number(rd.sizeBytes) || 0,
          mimeType: String(rd.mimeType || 'video/webm'),
          mode: String(rd.mode || 'slides-cam'),
          notes: String(rd.notes || ''),
          createdAtIso: tsToIso(rd.createdAt),
        };
      });

      projects.push({
        id: d.id,
        ownerId: String(data.ownerId || ownerId),
        title: String(data.title || 'Untitled Webinar'),
        subtitle: String(data.subtitle || ''),
        author: String(data.author || 'Manjunath Kalburgi'),
        topic: String(data.topic || ''),
        audience: String(data.audience || ''),
        tone: String(data.tone || ''),
        durationMinutes: Number(data.durationMinutes) || 60,
        status: (data.status || 'draft') as WebinarStatus,
        pillars: Array.isArray(data.pillars) ? data.pillars.map(String) : [],
        coverImage: data.coverImage ? String(data.coverImage) : undefined,
        youtubeTitle: String(data.youtubeTitle || ''),
        youtubeDescription: String(data.youtubeDescription || ''),
        youtubeTags: Array.isArray(data.youtubeTags) ? data.youtubeTags.map(String) : [],
        linkedinTitle: String(data.linkedinTitle || ''),
        linkedinCopy: String(data.linkedinCopy || ''),
        scheduledAt: String(data.scheduledAt || ''),
        publishedYoutubeUrl: String(data.publishedYoutubeUrl || ''),
        publishedLinkedinUrl: String(data.publishedLinkedinUrl || ''),
        roiDefaults: data.roiDefaults || {
          monthlyTraffic: 12000,
          conversionRate: 2.2,
          offerPrice: 79,
          adSpend: 3800,
          fulfillmentCostPerUnit: 8,
          platformFeePercent: 4.5,
        },
        modules,
        slides,
        recordings,
        createdAtIso: tsToIso(data.createdAt),
        updatedAtIso: tsToIso(data.updatedAt),
        isDemo: false,
      });
    }

    projects.sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
    return projects;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveNewWebinarToCloud(ownerId: string, webinar: WebinarProject): Promise<WebinarProject> {
  const webinarId = safeId('web');
  const webinarPath = `webinars/${webinarId}`;
  try {
    const batch = writeBatch(db);
    const webRef = doc(db, 'webinars', webinarId);

    const safeModules = webinar.modules.slice(0, 50);
    const safeSlides = webinar.slides.slice(0, 100);

    const webDoc: Record<string, unknown> = {
      ownerId,
      title: clampStr(webinar.title || 'Untitled Webinar', 160),
      subtitle: clampStr(webinar.subtitle, 260),
      author: clampStr(webinar.author || 'Manjunath Kalburgi', 120),
      topic: clampStr(webinar.topic || webinar.title || 'Webinar Topic', 400),
      audience: clampStr(webinar.audience, 200),
      tone: clampStr(webinar.tone, 60),
      durationMinutes: Math.min(240, Math.max(5, Number(webinar.durationMinutes) || 60)),
      status: ['draft', 'recorded', 'scheduled', 'published'].includes(webinar.status) ? webinar.status : 'draft',
      pillars: clampList(webinar.pillars, 10, 220),
      youtubeTitle: clampStr(webinar.youtubeTitle, 140),
      youtubeDescription: clampStr(webinar.youtubeDescription, 5000),
      youtubeTags: clampList(webinar.youtubeTags, 15, 60),
      linkedinTitle: clampStr(webinar.linkedinTitle, 160),
      linkedinCopy: clampStr(webinar.linkedinCopy, 3000),
      scheduledAt: clampStr(webinar.scheduledAt, 60),
      publishedYoutubeUrl: clampStr(webinar.publishedYoutubeUrl, 500),
      publishedLinkedinUrl: clampStr(webinar.publishedLinkedinUrl, 500),
      roiDefaults: {
        monthlyTraffic: Math.max(0, Math.min(100000000, Number(webinar.roiDefaults.monthlyTraffic) || 0)),
        conversionRate: Math.max(0, Math.min(100, Number(webinar.roiDefaults.conversionRate) || 0)),
        offerPrice: Math.max(0, Math.min(10000000, Number(webinar.roiDefaults.offerPrice) || 0)),
        adSpend: Math.max(0, Math.min(100000000, Number(webinar.roiDefaults.adSpend) || 0)),
        fulfillmentCostPerUnit: Math.max(0, Math.min(10000000, Number(webinar.roiDefaults.fulfillmentCostPerUnit) || 0)),
        platformFeePercent: Math.max(0, Math.min(100, Number(webinar.roiDefaults.platformFeePercent) || 0)),
      },
      modulesCount: safeModules.length,
      slidesCount: safeSlides.length,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (webinar.coverImage) {
      webDoc.coverImage = clampStr(webinar.coverImage, 500);
    }

    batch.set(webRef, webDoc);
    await batch.commit();

    // Commit subcollections in a second batch after parent exists so Master Gate exists() passes
    const subBatch = writeBatch(db);
    const savedModules: LessonModule[] = safeModules.map((m, idx) => {
      const mId = safeId('mod');
      const mRef = doc(db, `webinars/${webinarId}/modules`, mId);
      subBatch.set(mRef, {
        ownerId,
        order: idx,
        title: clampStr(m.title || `Module ${idx + 1}`, 160),
        startMinute: Math.max(0, Math.min(300, Number(m.startMinute) || 0)),
        durationMinutes: Math.max(1, Math.min(180, Number(m.durationMinutes) || 5)),
        objective: clampStr(m.objective, 600),
        keyPoints: clampList(m.keyPoints, 10, 300),
        interactionPrompt: clampStr(m.interactionPrompt, 500),
        deliverable: clampStr(m.deliverable, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ...m, id: mId, order: idx };
    });

    const validLayouts = new Set(['cover', 'bullets', 'comparison', 'formula', 'live-demo', 'pillars', 'qa', 'cta']);
    const savedSlides: SlideItem[] = safeSlides.map((s, idx) => {
      const sId = safeId('sld');
      const sRef = doc(db, `webinars/${webinarId}/slides`, sId);
      const layout = validLayouts.has(s.layout) ? s.layout : 'bullets';
      subBatch.set(sRef, {
        ownerId,
        order: idx,
        title: clampStr(s.title || `Slide ${idx + 1}`, 160),
        subtitle: clampStr(s.subtitle, 300),
        layout,
        bullets: clampList(s.bullets, 8, 300),
        speakerNotes: clampStr(s.speakerNotes, 1500),
        scriptText: clampStr(s.scriptText, 12000),
        timestampRange: clampStr(s.timestampRange || '00:00 – 05:00', 40),
        durationMinutes: Math.max(0.5, Math.min(60, Number(s.durationMinutes) || 5)),
        cueNote: clampStr(s.cueNote, 400),
        visualMetricLabel: clampStr(s.visualMetricLabel, 100),
        visualMetricValue: clampStr(s.visualMetricValue, 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ...s, id: sId, order: idx, layout };
    });

    await subBatch.commit();

    const now = new Date().toISOString();
    return {
      ...webinar,
      id: webinarId,
      ownerId,
      modules: savedModules,
      slides: savedSlides,
      recordings: [],
      createdAtIso: now,
      updatedAtIso: now,
      isDemo: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, webinarPath);
  }
}

export async function updateWebinarPublishMeta(
  webinarId: string,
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
): Promise<void> {
  const path = `webinars/${webinarId}`;
  try {
    await updateDoc(doc(db, 'webinars', webinarId), {
      status: meta.status,
      youtubeTitle: clampStr(meta.youtubeTitle, 140),
      youtubeDescription: clampStr(meta.youtubeDescription, 5000),
      youtubeTags: clampList(meta.youtubeTags, 15, 60),
      linkedinTitle: clampStr(meta.linkedinTitle, 160),
      linkedinCopy: clampStr(meta.linkedinCopy, 3000),
      scheduledAt: clampStr(meta.scheduledAt, 60),
      publishedYoutubeUrl: clampStr(meta.publishedYoutubeUrl, 500),
      publishedLinkedinUrl: clampStr(meta.publishedLinkedinUrl, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateWebinarRoiDefaults(
  webinarId: string,
  roiDefaults: WebinarProject['roiDefaults']
): Promise<void> {
  const path = `webinars/${webinarId}`;
  try {
    await updateDoc(doc(db, 'webinars', webinarId), {
      roiDefaults: {
        monthlyTraffic: Math.max(0, Math.min(100000000, Number(roiDefaults.monthlyTraffic) || 0)),
        conversionRate: Math.max(0, Math.min(100, Number(roiDefaults.conversionRate) || 0)),
        offerPrice: Math.max(0, Math.min(10000000, Number(roiDefaults.offerPrice) || 0)),
        adSpend: Math.max(0, Math.min(100000000, Number(roiDefaults.adSpend) || 0)),
        fulfillmentCostPerUnit: Math.max(0, Math.min(10000000, Number(roiDefaults.fulfillmentCostPerUnit) || 0)),
        platformFeePercent: Math.max(0, Math.min(100, Number(roiDefaults.platformFeePercent) || 0)),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSlideInCloud(webinarId: string, slide: SlideItem): Promise<void> {
  const path = `webinars/${webinarId}/slides/${slide.id}`;
  try {
    await updateDoc(doc(db, `webinars/${webinarId}/slides`, slide.id), {
      order: slide.order,
      title: clampStr(slide.title, 160),
      subtitle: clampStr(slide.subtitle, 300),
      layout: slide.layout,
      bullets: clampList(slide.bullets, 8, 300),
      speakerNotes: clampStr(slide.speakerNotes, 1500),
      scriptText: clampStr(slide.scriptText, 12000),
      timestampRange: clampStr(slide.timestampRange, 40),
      durationMinutes: Math.max(0.5, Math.min(60, Number(slide.durationMinutes) || 5)),
      cueNote: clampStr(slide.cueNote, 400),
      visualMetricLabel: clampStr(slide.visualMetricLabel, 100),
      visualMetricValue: clampStr(slide.visualMetricValue, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateModuleInCloud(webinarId: string, mod: LessonModule): Promise<void> {
  const path = `webinars/${webinarId}/modules/${mod.id}`;
  try {
    await updateDoc(doc(db, `webinars/${webinarId}/modules`, mod.id), {
      order: mod.order,
      title: clampStr(mod.title, 160),
      startMinute: Math.max(0, Math.min(300, Number(mod.startMinute) || 0)),
      durationMinutes: Math.max(1, Math.min(180, Number(mod.durationMinutes) || 5)),
      objective: clampStr(mod.objective, 600),
      keyPoints: clampList(mod.keyPoints, 10, 300),
      interactionPrompt: clampStr(mod.interactionPrompt, 500),
      deliverable: clampStr(mod.deliverable, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveRecordingMetaToCloud(
  ownerId: string,
  webinarId: string,
  meta: Omit<RecordingMeta, 'id' | 'createdAtIso' | 'localUrl'>
): Promise<RecordingMeta> {
  const recId = safeId('rec');
  const path = `webinars/${webinarId}/recordings/${recId}`;
  try {
    await setDoc(doc(db, `webinars/${webinarId}/recordings`, recId), {
      ownerId,
      title: clampStr(meta.title, 160),
      durationSec: Math.max(0, Math.min(28800, Math.round(meta.durationSec))),
      sizeBytes: Math.max(0, Math.min(5000000000, Math.round(meta.sizeBytes))),
      mimeType: clampStr(meta.mimeType, 80),
      mode: clampStr(meta.mode, 40),
      notes: clampStr(meta.notes, 500),
      createdAt: serverTimestamp(),
    });
    return {
      ...meta,
      id: recId,
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteWebinarFromCloud(webinarId: string): Promise<void> {
  const path = `webinars/${webinarId}`;
  try {
    const [modSnap, slideSnap, recSnap] = await Promise.all([
      getDocs(query(collection(db, `webinars/${webinarId}/modules`), limit(50))),
      getDocs(query(collection(db, `webinars/${webinarId}/slides`), limit(100))),
      getDocs(query(collection(db, `webinars/${webinarId}/recordings`), limit(50))),
    ]);
    const batch = writeBatch(db);
    modSnap.docs.forEach((d) => batch.delete(d.ref));
    slideSnap.docs.forEach((d) => batch.delete(d.ref));
    recSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'webinars', webinarId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Local IndexedDB storage for recorded video Blobs (keeps large binary video out of Firestore 1MB docs)
const IDB_NAME = 'stagedesk-recordings';
const IDB_STORE = 'blobs';

function openRecDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveRecordingBlobLocal(id: string, blob: Blob): Promise<void> {
  const dbRef = await openRecDb();
  return new Promise((resolve, reject) => {
    const tx = dbRef.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getRecordingBlobLocal(id: string): Promise<Blob | null> {
  const dbRef = await openRecDb();
  return new Promise((resolve, reject) => {
    const tx = dbRef.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(id);
    req.onsuccess = () => resolve((req.result as Blob) || null);
    req.onerror = () => reject(req.error);
  });
}
