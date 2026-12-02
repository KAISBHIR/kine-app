import { RTL_LOCALES, type Locale, type SessionRecord } from '@kine/shared';
import { chartsRange } from '../app/exercise';
import { cueLabel, formatDate, formatDuration, safeExercise, safeExerciseName } from '../app/format';
import { getLocale, t } from '../i18n';

/** Portrait 4:5 — fills a WhatsApp / Messages preview without cropping. */
export const IMAGE_W = 1080;
export const IMAGE_H = 1350;

const C = {
  bg: '#f3f7f7',
  card: '#ffffff',
  border: '#e2eaec',
  text: '#0d1b24',
  muted: '#52626c',
  teal: '#0f766e',
  tealLight: '#2dd4bf',
  gold: '#fcd34d',
  good: '#15803d',
  mid: '#b45309',
  low: '#b91c1c',
  track: '#e5eef0',
};

function fonts(locale: Locale) {
  const ar = locale === 'ar';
  return {
    display: ar ? '"Noto Sans Arabic", sans-serif' : '"Plus Jakarta Sans", "Inter Variable", sans-serif',
    body: ar ? '"Noto Sans Arabic", sans-serif' : '"Inter Variable", sans-serif',
  };
}

/**
 * Renders the session summary as a shareable PNG.
 *
 * The image a physio receives on WhatsApp is the product's first impression
 * on the clinician side, so it is laid out like a report: who/when, the
 * headline numbers, one row per exercise with every repetition, corrections,
 * and the honest small print (draft thresholds, camera estimate, skeleton
 * only — no image of the patient).
 */
export async function renderSummaryImage(record: SessionRecord): Promise<Blob> {
  const locale = getLocale();
  const F = fonts(locale);
  const rtl = RTL_LOCALES.has(locale);
  try {
    await Promise.all([
      document.fonts.load(`800 64px ${F.display}`),
      document.fonts.load(`600 30px ${F.body}`),
    ]);
  } catch {
    // Fonts unavailable offline: the system fallback still renders cleanly.
  }

  const canvas = document.createElement('canvas');
  canvas.width = IMAGE_W;
  canvas.height = IMAGE_H;
  const ctx = canvas.getContext('2d')!;
  ctx.direction = rtl ? 'rtl' : 'ltr';
  const M = 64; // page margin
  /** Mirror an x position for right-to-left layouts. */
  const X = (x: number) => (rtl ? IMAGE_W - x : x);

  const text = (
    s: string,
    x: number,
    y: number,
    font: string,
    color: string,
    align: CanvasTextAlign = 'start',
    maxWidth?: number,
  ) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    if (maxWidth) {
      // Shrink the font rather than overflow or ellipsise a name.
      let size = parseInt(/(\d+)px/.exec(font)?.[1] ?? '30', 10);
      while (size > 18 && ctx.measureText(s).width > maxWidth) {
        size -= 2;
        ctx.font = font.replace(/\d+px/, `${size}px`);
      }
    }
    ctx.fillText(s, X(x), y);
  };

  // --- background + hero ---------------------------------------------------
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, IMAGE_W, IMAGE_H);

  const heroH = 500;
  const g = ctx.createLinearGradient(0, 0, IMAGE_W, heroH);
  g.addColorStop(0, '#0f766e');
  g.addColorStop(0.55, '#0e6a78');
  g.addColorStop(1, '#173f63');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, IMAGE_W, heroH);
  const glow = ctx.createRadialGradient(X(940), 40, 10, X(940), 40, 420);
  glow.addColorStop(0, 'rgba(94,234,212,0.35)');
  glow.addColorStop(1, 'rgba(94,234,212,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, IMAGE_W, heroH);

  // brand
  roundRect(ctx, X(M) - (rtl ? 56 : 0), 52, 56, 56, 16, 'rgba(255,255,255,0.18)');
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const bx = rtl ? X(M) - 56 : X(M);
  ctx.beginPath();
  ctx.arc(bx + 20, 68, 4.5, 0, Math.PI * 2);
  ctx.moveTo(bx + 20, 80);
  ctx.lineTo(bx + 20, 94);
  ctx.lineTo(bx + 32, 94);
  ctx.lineTo(bx + 42, 85);
  ctx.stroke();
  ctx.restore();
  text(t('app.name'), M + 76, 92, `700 32px ${F.display}`, '#ffffff');

  // title block
  text(t('done.eyebrow').toUpperCase(), M, 190, `700 26px ${F.body}`, 'rgba(255,255,255,0.8)');
  const totals = record.totals;
  text(
    t(totals.reps > 0 ? 'done.title' : 'done.titleNone'),
    M,
    262,
    `800 68px ${F.display}`,
    '#ffffff',
    'start',
    600,
  );
  const date = formatDate(record.startedAt);
  text(date.charAt(0).toUpperCase() + date.slice(1), M, 314, `500 30px ${F.body}`, 'rgba(255,255,255,0.85)');

  // quality ring
  const rcx = X(IMAGE_W - M - 120);
  const rcy = 235;
  ctx.lineWidth = 20;
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath();
  ctx.arc(rcx, rcy, 112, 0, Math.PI * 2);
  ctx.stroke();
  if (totals.quality !== null) {
    ctx.strokeStyle = C.gold;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(rcx, rcy, 112, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * totals.quality) / 100);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  ctx.font = `800 64px ${F.display}`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(totals.quality === null ? '—' : `${totals.quality}%`, rcx, rcy + 16);
  ctx.font = `600 24px ${F.body}`;
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText(t('done.quality'), rcx, rcy + 52);

  // stats row
  const stats: Array<[string, string]> = [
    [String(totals.reps), t('done.reps')],
    [formatDuration(totals.durationMs), t('done.duration')],
    [`${totals.exercisesDone}/${totals.exercisesPlanned}`, t('done.exercisesDone')],
  ];
  const gap = 18;
  const boxW = (IMAGE_W - M * 2 - gap * 2) / 3;
  stats.forEach(([value, label], i) => {
    const left = M + i * (boxW + gap);
    const bxx = rtl ? IMAGE_W - left - boxW : left;
    roundRect(ctx, bxx, 366, boxW, 104, 22, 'rgba(255,255,255,0.13)');
    text(value, left + 24, 418, `800 40px ${F.display}`, '#ffffff');
    text(label, left + 24, 452, `500 24px ${F.body}`, 'rgba(255,255,255,0.82)');
  });

  // --- exercise rows -------------------------------------------------------
  let y = 540;
  const rowH = 186;
  for (const ex of record.exercises) {
    const def = safeExercise(ex.exerciseId);
    const s = ex.summary;
    const done = s && s.reps > 0;
    roundRect(ctx, M, y, IMAGE_W - M * 2, rowH, 28, done ? C.card : '#eef3f4', C.border);

    text(safeExerciseName(ex.exerciseId), M + 32, y + 56, `700 34px ${F.display}`, C.text, 'start', 640);

    if (!done) {
      text(t('done.notDone'), M + 32, y + 100, `500 26px ${F.body}`, C.muted);
      y += rowH + 18;
      continue;
    }

    const parts = [`${s.reps}/${ex.targetReps} ${t('done.repsShort')}`];
    if (def && chartsRange(def) && s.bestPeakDeg !== null) parts.push(`~${Math.round(s.bestPeakDeg)}°`);
    if (def?.side === 'either') {
      parts.push(
        `${t('done.leftArm')} ${s.perSide.left?.reps ?? 0} · ${t('done.rightArm')} ${s.perSide.right?.reps ?? 0}`,
      );
    }
    text(parts.join('  ·  '), M + 32, y + 98, `500 25px ${F.body}`, C.muted, 'start', 700);

    if (s.quality !== null) {
      const qColor = s.quality >= 75 ? C.good : s.quality >= 50 ? C.mid : C.low;
      const qx = rtl ? M + 24 : IMAGE_W - M - 24 - 124;
      roundRect(ctx, qx, y + 26, 124, 58, 18, hexA(qColor, 0.12));
      ctx.font = `800 32px ${F.display}`;
      ctx.fillStyle = qColor;
      ctx.textAlign = 'center';
      ctx.fillText(`${s.quality}%`, qx + 62, y + 66);
    }

    // one bar per rep
    const values = def && chartsRange(def) ? s.repLog.map((r) => r.peakDeg) : s.repLog.map((r) => r.quality);
    const goal = def && chartsRange(def) ? def.rom.goalPeakDeg : 80;
    const top = def && chartsRange(def) ? Math.max(goal * 1.12, ...values) : 100;
    const chartX = M + 32;
    const chartW = IMAGE_W - M * 2 - 64;
    const chartY = y + 122;
    const chartH = 44;
    const n = Math.max(values.length, 1);
    const bw = Math.min(40, (chartW - (n - 1) * 8) / n);
    values.forEach((v, i) => {
      const h = Math.max(6, (v / top) * chartH);
      const bx2 = rtl ? chartX + chartW - (i + 1) * (bw + 8) + 8 : chartX + i * (bw + 8);
      roundRect(ctx, bx2, chartY + chartH - h, bw, h, Math.min(8, bw / 2), v >= goal ? C.teal : C.tealLight);
    });
    y += rowH + 18;
  }

  // --- corrections ---------------------------------------------------------
  const counts = new Map<string, number>();
  let rejected = 0;
  for (const ex of record.exercises) {
    if (!ex.summary) continue;
    const def = safeExercise(ex.exerciseId);
    for (const [id, n] of Object.entries(ex.summary.cues)) {
      const label = cueLabel(def, id);
      counts.set(label, (counts.get(label) ?? 0) + n);
    }
    rejected += ex.summary.rejectedReps;
  }
  if (rejected) counts.set(t('done.tooFast'), rejected);
  const corrections = counts.size
    ? `${t('done.cuesTitle')} : ${[...counts].map(([l, n]) => `${l} ×${n}`).join(' · ')}`
    : t('done.noCues');
  text(corrections, M, Math.min(y + 34, IMAGE_H - 150), `600 26px ${F.body}`, C.text, 'start', IMAGE_W - M * 2);

  // --- footer --------------------------------------------------------------
  ctx.fillStyle = C.border;
  ctx.fillRect(M, IMAGE_H - 118, IMAGE_W - M * 2, 2);
  text(t('img.skeletonOnly'), M, IMAGE_H - 76, `600 23px ${F.body}`, C.teal, 'start', IMAGE_W - M * 2);
  text(t('img.smallPrint'), M, IMAGE_H - 40, `500 21px ${F.body}`, C.muted, 'start', IMAGE_W - M * 2);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'),
  );
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
