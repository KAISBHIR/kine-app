import type { DayStatus } from './types';

/**
 * Calendar maths for a patient's programme. Everything works on 'YYYY-MM-DD'
 * strings in the patient's own calendar, never on instants, so a session at
 * 23:30 counts for the day the patient lived it, whatever the server's zone.
 */

export interface Schedule {
  startDate: string;
  endDate: string | null;
  daysOfWeek: number[];
}

/** Day of week of a calendar date, 0 = Sunday. Timezone-free. */
export function dayOfWeek(date: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** A local Date → its 'YYYY-MM-DD' in the device's own time zone. */
export function localDateOf(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isScheduled(s: Schedule | null, date: string): boolean {
  if (!s) return false;
  if (date < s.startDate) return false;
  if (s.endDate && date > s.endDate) return false;
  return s.daysOfWeek.includes(dayOfWeek(date));
}

/** The first scheduled day strictly after `date`, within a year; null if none. */
export function nextScheduled(s: Schedule | null, date: string): string | null {
  if (!s || s.daysOfWeek.length === 0) return null;
  for (let i = 1; i <= 366; i++) {
    const d = addDays(date, i);
    if (s.endDate && d > s.endDate) return null;
    if (isScheduled(s, d)) return d;
  }
  return null;
}

/**
 * What happened on one day.
 *   done    a session was completed (scheduled day)
 *   extra   a session on a day that was not scheduled
 *   missed  scheduled, in the past, nothing done
 *   planned scheduled, today or later, not done yet
 *   rest    not scheduled, nothing done
 */
export function dayStatus(s: Schedule | null, date: string, today: string, hasSession: boolean): DayStatus {
  const scheduled = isScheduled(s, date);
  if (hasSession) return scheduled ? 'done' : 'extra';
  if (!scheduled) return 'rest';
  return date < today ? 'missed' : 'planned';
}

/**
 * Share of scheduled days actually done over the `days` days ending today.
 * Today counts only once it is done (the patient still has time).
 * Null when nothing was scheduled in that window.
 */
export function adherence(
  s: Schedule | null,
  today: string,
  days: number,
  sessionDates: ReadonlySet<string>,
): number | null {
  let due = 0;
  let done = 0;
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    if (!isScheduled(s, d)) continue;
    const did = sessionDates.has(d);
    if (d === today && !did) continue;
    due++;
    if (did) done++;
  }
  return due ? done / due : null;
}
