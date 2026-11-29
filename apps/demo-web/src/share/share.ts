import type { SessionRecord } from '@kine/shared';
import { chartsRange } from '../app/exercise';
import { formatDate, formatDuration, safeExercise, safeExerciseName } from '../app/format';
import { t } from '../i18n';

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled';

/**
 * Hands files to the phone's own share sheet (WhatsApp, Messages, Mail…).
 *
 * Must be called straight from a tap with nothing slow awaited first: iOS
 * Safari refuses `navigator.share` once the tap's user activation has been
 * spent on an await. That is why the summary renders the files in advance.
 * Where file sharing is unavailable (most desktops) the files download.
 */
export async function shareFiles(files: File[], title: string, text: string): Promise<ShareOutcome> {
  const canShareFiles =
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files });

  if (canShareFiles) {
    try {
      await navigator.share({ files, title, text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // NotAllowedError (activation lost) or a target that rejected the files:
      // fall through to a download so the patient is never left with nothing.
    }
  }
  for (const f of files) downloadBlob(f, f.name);
  return 'downloaded';
}

export async function shareText(title: string, text: string): Promise<ShareOutcome | 'copied'> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'cancelled';
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** "seance-2026-11-30" — a filename that sorts by date on any phone. */
export function fileStem(record: SessionRecord): string {
  // The patient's local date — the ISO string is UTC and is off by a day
  // for a late-evening session.
  const d = new Date(record.startedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `seance-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Plain-text summary for the physio — counts only, no name, no imagery. */
export function summaryText(record: SessionRecord): string {
  const tt = record.totals;
  const lines = [
    t('done.shareHeading'),
    formatDate(record.startedAt),
    `${tt.reps} ${t('done.reps')} · ${t('done.quality')} ${tt.quality === null ? '—' : `${tt.quality}%`} · ${t('done.duration')} ${formatDuration(tt.durationMs)}`,
    '',
  ];
  for (const ex of record.exercises) {
    const def = safeExercise(ex.exerciseId);
    const s = ex.summary;
    const name = safeExerciseName(ex.exerciseId);
    if (!s || s.reps === 0) {
      lines.push(`• ${name} — ${t('done.notDone')}`);
      continue;
    }
    const parts = [`${s.reps}/${ex.targetReps} ${t('done.repsShort')}`];
    if (s.quality !== null) parts.push(`${t('done.quality')} ${s.quality}%`);
    if (def && chartsRange(def) && s.bestPeakDeg !== null) parts.push(`~${Math.round(s.bestPeakDeg)}°`);
    if (def?.side === 'either') {
      parts.push(
        `${t('done.leftArm')} ${s.perSide.left?.reps ?? 0} / ${t('done.rightArm')} ${s.perSide.right?.reps ?? 0}`,
      );
    }
    lines.push(`• ${name} — ${parts.join(' · ')}`);
  }
  lines.push('', t('img.smallPrint'));
  return lines.join('\n');
}
