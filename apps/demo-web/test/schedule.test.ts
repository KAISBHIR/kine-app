import { describe, expect, it } from 'vitest';
import { addDays, adherence, dayOfWeek, dayStatus, isScheduled, nextScheduled } from '../src/api/schedule';

// Mon/Wed/Fri from Mon 2 Nov 2026 to Sun 29 Nov 2026.
const MWF = { startDate: '2026-11-02', endDate: '2026-11-29', daysOfWeek: [1, 3, 5] };

describe('calendar maths', () => {
  it('knows the day of the week without time zones', () => {
    expect(dayOfWeek('2026-11-30')).toBe(1); // Monday
    expect(dayOfWeek('2026-11-29')).toBe(0); // Sunday
  });

  it('adds days across months', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe("a patient's schedule", () => {
  it('is due on the chosen weekdays within the dates only', () => {
    expect(isScheduled(MWF, '2026-11-04')).toBe(true); // Wed
    expect(isScheduled(MWF, '2026-11-05')).toBe(false); // Thu
    expect(isScheduled(MWF, '2026-10-30')).toBe(false); // before start
    expect(isScheduled(MWF, '2026-11-30')).toBe(false); // after end
  });

  it('finds the next session day', () => {
    expect(nextScheduled(MWF, '2026-11-05')).toBe('2026-11-06');
    expect(nextScheduled(MWF, '2026-11-27')).toBeNull(); // programme over
  });

  it('labels each day for the physio', () => {
    expect(dayStatus(MWF, '2026-11-04', '2026-11-10', true)).toBe('done');
    expect(dayStatus(MWF, '2026-11-04', '2026-11-10', false)).toBe('missed');
    expect(dayStatus(MWF, '2026-11-11', '2026-11-10', false)).toBe('planned');
    expect(dayStatus(MWF, '2026-11-05', '2026-11-10', true)).toBe('extra');
    expect(dayStatus(MWF, '2026-11-05', '2026-11-10', false)).toBe('rest');
  });

  it('measures adherence without penalising a today still to come', () => {
    // Window 2–11 Nov: due Mon 2, Wed 4, Fri 6, Mon 9 (+ Wed 11 = today, not done).
    const done = new Set(['2026-11-02', '2026-11-04', '2026-11-09']);
    expect(adherence(MWF, '2026-11-11', 10, done)).toBe(3 / 4);
    expect(adherence(MWF, '2026-11-11', 10, new Set([...done, '2026-11-11']))).toBe(4 / 5);
    expect(adherence(null, '2026-11-11', 10, done)).toBeNull();
  });
});
