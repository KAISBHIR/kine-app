import type { ProgramDto, ReviewDto, SessionSummaryDto } from '../src/api/types';
import { iso, q } from './db';

interface ProgramRow {
  id: string;
  title: string;
  start_date: string;
  end_date: string | null;
  days_of_week: number[];
  notes: string;
}

/** The active programme of each given patient, with its items. */
export async function activePrograms(patientIds: string[]): Promise<Map<string, ProgramDto>> {
  const out = new Map<string, ProgramDto>();
  if (patientIds.length === 0) return out;
  const programs = await q<ProgramRow & { patient_id: string }>(
    `select id, patient_id, title, start_date::text as start_date, end_date::text as end_date,
            days_of_week, notes
       from programs where active and patient_id = any($1::uuid[])`,
    [patientIds],
  );
  if (programs.length === 0) return out;
  const items = await q<{ program_id: string; exercise_id: string; target_reps: number; sets: number }>(
    `select program_id, exercise_id, target_reps, sets from program_items
      where program_id = any($1::uuid[]) order by position`,
    [programs.map((p) => p.id)],
  );
  for (const p of programs) {
    out.set(p.patient_id, {
      id: p.id,
      title: p.title,
      startDate: p.start_date,
      endDate: p.end_date,
      daysOfWeek: p.days_of_week.map(Number),
      notes: p.notes,
      items: items
        .filter((i) => i.program_id === p.id)
        .map((i) => ({ exerciseId: i.exercise_id, targetReps: i.target_reps, sets: i.sets })),
    });
  }
  return out;
}

export async function activeProgram(patientId: string): Promise<ProgramDto | null> {
  return (await activePrograms([patientId])).get(patientId) ?? null;
}

export interface SessionRow {
  id: string;
  patient_id: string;
  local_date: string;
  started_at: Date;
  ended_at: Date;
  totals: SessionSummaryDto['totals'];
  has_video: boolean;
  r_rating: number | null;
  r_status: ReviewDto['status'] | null;
  r_comment: string | null;
  r_note: string | null;
  r_updated: Date | null;
  r_staff: string | null;
}

/** Columns for a session list with its review, joined from `sessions s`. */
export const SESSION_COLS = `
  s.id, s.patient_id, s.local_date::text as local_date, s.started_at, s.ended_at, s.totals,
  (s.video_pathname is not null) as has_video,
  r.rating as r_rating, r.status as r_status, r.comment_patient as r_comment,
  r.note_internal as r_note, r.updated_at as r_updated, st.name as r_staff`;

export const SESSION_JOINS = `
  left join reviews r on r.session_id = s.id
  left join staff st on st.id = r.staff_id`;

export function toReview(row: SessionRow, includeInternal: boolean): ReviewDto | null {
  if (row.r_rating === null || row.r_status === null) return null;
  return {
    rating: row.r_rating,
    status: row.r_status,
    commentPatient: row.r_comment ?? '',
    ...(includeInternal ? { noteInternal: row.r_note ?? '' } : {}),
    staffName: row.r_staff,
    updatedAt: iso(row.r_updated),
  };
}

export function toSummary(row: SessionRow, includeInternal: boolean): SessionSummaryDto {
  return {
    id: row.id,
    localDate: row.local_date,
    startedAt: iso(row.started_at),
    endedAt: iso(row.ended_at),
    totals: row.totals,
    hasVideo: row.has_video,
    review: toReview(row, includeInternal),
  };
}
