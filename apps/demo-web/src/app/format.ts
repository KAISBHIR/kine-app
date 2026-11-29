import { exerciseName, say } from '@kine/shared';
import { getExercise } from '@kine/exercise-library';
import type { ExerciseDefinition } from '@kine/movement-engine';
import { getLocale } from '../i18n';

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** "vendredi 27 novembre" — the locale's own long date. */
export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Date(iso).toLocaleDateString(getLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...opts,
  });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' });
}

/** Whole calendar days between a date and today (0 = today, 1 = yesterday). */
export function daysAgo(iso: string, now = new Date()): number {
  const a = new Date(iso);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((start(now) - start(a)) / 86_400_000);
}

/** "aujourd'hui", "hier", or the date — through Intl so every locale is right. */
export function relativeDay(iso: string): string {
  const d = daysAgo(iso);
  if (d <= 1) {
    const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto' });
    return rtf.format(-d, 'day');
  }
  return formatDate(iso, { weekday: undefined });
}

/** Name of an exercise, resilient to an id that is no longer in the library. */
export function safeExerciseName(exerciseId: string): string {
  try {
    return exerciseName(getExercise(exerciseId).nameKey, getLocale());
  } catch {
    return exerciseId;
  }
}

export function safeExercise(exerciseId: string): ExerciseDefinition | null {
  try {
    return getExercise(exerciseId);
  } catch {
    return null;
  }
}

/** Summary counts are keyed by rule id; show the patient the cue they heard. */
export function cueLabel(exercise: ExerciseDefinition | null, ruleId: string): string {
  const rule = exercise?.formRules.find((r) => r.id === ruleId);
  if (!rule) return ruleId;
  try {
    return say(rule.cueKey, getLocale());
  } catch {
    return ruleId;
  }
}
