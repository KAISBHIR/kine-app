import { RTL_LOCALES, type Frame, type SessionRecord } from '@kine/shared';
import { chartsRange } from '../app/exercise';
import { safeExercise, safeExerciseName } from '../app/format';
import { getLocale, t } from '../i18n';
import { ARM_INDICES, fitFramesToBody, landmarksAt } from '../replay';
import { drawSkeleton } from '../skeleton';
import { bestReps, inflateTrack, sliceFrames } from '../store/record';

const W = 720;
const H = 900;
const FPS = 30;
const TITLE_MS = 1400;
const OUTRO_MS = 1800;

/**
 * MP4 first: it plays inline in WhatsApp and iMessage on every phone. WebM
 * is the fallback where the browser cannot record MP4 (older Android Chrome).
 */
const CLIP_MIME_TYPES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export function clipMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
  return CLIP_MIME_TYPES.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export function clipExtension(mime: string): string {
  return mime.startsWith('video/mp4') ? 'mp4' : 'webm';
}

interface Scene {
  kind: 'title' | 'rep' | 'outro';
  ms: number;
  name?: string;
  sub?: string;
  frames?: Frame[];
}

/**
 * A short, skeleton-only video of the session: the best repetition of each
 * exercise, introduced by a title card, closed by the totals. ~15–25 s.
 *
 * It is drawn on an offscreen canvas and recorded in real time, so it takes
 * as long to make as it lasts; the summary starts it in the background the
 * moment it opens. No camera image is involved at any point.
 */
export async function renderReplayClip(
  record: SessionRecord,
  onProgress?: (ratio: number) => void,
  signal?: AbortSignal,
): Promise<Blob | null> {
  const mime = clipMimeType();
  const track = record.skeleton;
  if (!mime || !track) return null;

  const all = inflateTrack(track);
  const highlights = bestReps(record);
  if (highlights.length === 0) return null;

  const scenes: Scene[] = [];
  for (const h of highlights) {
    const ex = record.exercises[h.exerciseIndex]!;
    const def = safeExercise(ex.exerciseId);
    const raw = sliceFrames(all, h.fromT, h.toT);
    if (raw.length < 2) continue;
    const frames = fitFramesToBody(raw, track.aspect, W / (H - 180));
    const sub =
      def && chartsRange(def)
        ? `${t('clip.bestRep')} · ~${Math.round(h.peakDeg)}° · ${h.quality}%`
        : `${t('clip.bestRep')} · ${h.quality}%`;
    scenes.push({ kind: 'title', ms: TITLE_MS, name: safeExerciseName(ex.exerciseId), sub });
    scenes.push({ kind: 'rep', ms: frames.at(-1)!.t - frames[0]!.t, frames, name: safeExerciseName(ex.exerciseId), sub });
  }
  if (scenes.length === 0) return null;
  scenes.push({ kind: 'outro', ms: OUTRO_MS });

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const rtl = RTL_LOCALES.has(getLocale());
  ctx.direction = rtl ? 'rtl' : 'ltr';
  const display = getLocale() === 'ar' ? '"Noto Sans Arabic", sans-serif' : '"Plus Jakarta Sans", "Inter Variable", sans-serif';
  const body = getLocale() === 'ar' ? '"Noto Sans Arabic", sans-serif' : '"Inter Variable", sans-serif';

  // The skeleton is drawn into its own canvas, then composited under the
  // captions, so drawSkeleton's clearRect never wipes the titles.
  const stage = document.createElement('canvas');
  stage.width = W;
  stage.height = H - 180;
  const sctx = stage.getContext('2d')!;

  const total = scenes.reduce((s, sc) => s + sc.ms, 0);
  const stream = canvas.captureStream(FPS);
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime.split(';')[0] }));
  });

  const background = () => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1d24');
    g.addColorStop(1, '#071015');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W / 2, H * 0.4, 20, W / 2, H * 0.4, W * 0.7);
    glow.addColorStop(0, 'rgba(45,212,191,0.16)');
    glow.addColorStop(1, 'rgba(45,212,191,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  };

  const brand = () => {
    ctx.font = `700 26px ${display}`;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.textAlign = 'center';
    ctx.fillText(t('app.name'), W / 2, 58);
    ctx.font = `500 19px ${body}`;
    ctx.fillStyle = 'rgba(94,234,212,0.9)';
    ctx.fillText(t('img.skeletonOnly'), W / 2, H - 32);
  };

  const drawScene = (sc: Scene, local: number) => {
    background();
    if (sc.kind === 'title') {
      const a = Math.min(1, local / 300);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.font = `800 46px ${display}`;
      ctx.fillStyle = '#ffffff';
      wrapCentered(ctx, sc.name ?? '', W / 2, H / 2 - 20, W - 120, 56);
      ctx.font = `600 26px ${body}`;
      ctx.fillStyle = '#fcd34d';
      ctx.fillText(sc.sub ?? '', W / 2, H / 2 + 70);
      ctx.globalAlpha = 1;
    } else if (sc.kind === 'rep' && sc.frames) {
      const lms = landmarksAt(sc.frames, sc.frames[0]!.t + local);
      if (lms) {
        drawSkeleton(sctx, lms, { highlight: ARM_INDICES, active: ARM_INDICES });
        // Same mirror as the live camera, so the patient recognises themselves.
        ctx.save();
        ctx.translate(W, 90);
        ctx.scale(-1, 1);
        ctx.drawImage(stage, 0, 0);
        ctx.restore();
      }
      ctx.textAlign = 'center';
      ctx.font = `700 30px ${display}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(sc.name ?? '', W / 2, H - 112, W - 80);
      ctx.font = `600 22px ${body}`;
      ctx.fillStyle = '#fcd34d';
      ctx.fillText(sc.sub ?? '', W / 2, H - 76, W - 80);
    } else {
      const tt = record.totals;
      ctx.textAlign = 'center';
      ctx.font = `800 96px ${display}`;
      ctx.fillStyle = '#fcd34d';
      ctx.fillText(tt.quality === null ? '—' : `${tt.quality}%`, W / 2, H / 2 - 30);
      ctx.font = `600 28px ${body}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t('done.quality'), W / 2, H / 2 + 14);
      ctx.font = `600 26px ${body}`;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(
        `${tt.reps} ${t('done.reps')} · ${tt.exercisesDone}/${tt.exercisesPlanned} ${t('done.exercisesDone')}`,
        W / 2,
        H / 2 + 70,
      );
    }
    brand();
  };

  // First frame before starting, so the video never opens on black.
  drawScene(scenes[0]!, 0);
  recorder.start(250);

  await new Promise<void>((resolve) => {
    const start = performance.now();
    const step = () => {
      const elapsed = performance.now() - start;
      // Leaving the summary cancels the clip: it must not steal CPU from
      // the pose model if a new session starts.
      if (elapsed >= total || signal?.aborted) {
        resolve();
        return;
      }
      let acc = 0;
      for (const sc of scenes) {
        if (elapsed < acc + sc.ms) {
          drawScene(sc, elapsed - acc);
          break;
        }
        acc += sc.ms;
      }
      onProgress?.(elapsed / total);
      // Timers, not rAF: rAF stops entirely when the phone screen dims,
      // which would freeze the recording mid-clip.
      setTimeout(step, 1000 / FPS);
    };
    step();
  });

  recorder.stop();
  for (const tr of stream.getTracks()) tr.stop();
  if (signal?.aborted) return null;
  onProgress?.(1);
  const blob = await done;
  return blob.size > 0 ? blob : null;
}

function wrapCentered(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
): void {
  const words = s.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  const top = y - ((lines.length - 1) * lineH) / 2;
  lines.forEach((l, i) => ctx.fillText(l, x, top + i * lineH));
}
