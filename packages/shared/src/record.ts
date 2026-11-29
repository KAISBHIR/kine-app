import type { SessionSummary } from './types';

/**
 * A completed session, as stored and as a clinician will one day review it.
 *
 * Platform-free on purpose: the patient app writes it (IndexedDB today), and a
 * clinician dashboard or a sync API can read the exact same shape later
 * without a migration. Contains no imagery — the skeleton track is landmark
 * coordinates only. Real video, when the patient consented, is stored apart
 * and referenced by `video`, never embedded here.
 */
export interface SessionRecord {
  id: string;
  /** Bump when the shape changes; readers migrate older records. */
  schemaVersion: 1;
  /** ISO 8601. */
  startedAt: string;
  endedAt: string;
  locale: string;
  appVersion: string;
  exercises: ExerciseRecord[];
  totals: SessionTotals;
  skeleton: SkeletonTrack | null;
  video: VideoMeta | null;
}

export interface ExerciseRecord {
  exerciseId: string;
  exerciseVersion: number;
  /** Copied from the definition at the time: a clinician sees what was validated then. */
  clinicalStatus: 'draft' | 'clinically_approved';
  targetReps: number;
  /** Null when the exercise was never started (skipped, or the session ended first). */
  summary: SessionSummary | null;
}

export interface SessionTotals {
  reps: number;
  /** Rep-weighted mean quality, 0..100. Null when no rep was counted. */
  quality: number | null;
  durationMs: number;
  exercisesDone: number;
  exercisesPlanned: number;
}

/**
 * Landmarks over time, compacted for storage.
 *
 * `indices` lists which of the 33 pose landmarks are kept; each frame's `p`
 * holds x, y, visibility for those landmarks in that order, rounded to 3
 * decimals. Times are re-based so the rest between exercises is removed.
 */
export interface SkeletonTrack {
  fps: number;
  /** Width / height of the camera image the coordinates are normalised to. */
  aspect: number;
  indices: number[];
  frames: Array<{ t: number; p: number[] }>;
  /** Where each exercise starts on the track's timeline, ms. */
  segments: Array<{ exerciseIndex: number; startT: number }>;
}

export interface VideoMeta {
  /** Recorded only with explicit consent; this is the proof it was given. */
  consent: true;
  mimeType: string;
  sizeBytes: number;
}
