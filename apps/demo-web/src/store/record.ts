import {
  LANDMARK_COUNT,
  type ExerciseRecord,
  type Frame,
  type Landmark,
  type SessionRecord,
  type SessionTotals,
  type SkeletonTrack,
  type VideoMeta,
} from '@kine/shared';

/**
 * Landmarks worth keeping for a replay: nose (head position), shoulders,
 * elbows, wrists, hips, knees, ankles. Face detail and fingers add bytes and
 * nothing a clinician needs to see.
 */
export const KEPT_LANDMARKS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28] as const;

/** 15 fps is smooth enough to read a movement and a quarter of the raw size. */
export const TRACK_FPS = 15;

export interface BuildRecordInput {
  id: string;
  startedAt: Date;
  endedAt: Date;
  locale: string;
  appVersion: string;
  /** One entry per programme item, in order, including ones never reached. */
  exercises: ExerciseRecord[];
  frames: Frame[];
  segments: SkeletonTrack['segments'];
  aspect: number;
  video: VideoMeta | null;
}

export function buildRecord(input: BuildRecordInput): SessionRecord {
  return {
    id: input.id,
    schemaVersion: 1,
    startedAt: input.startedAt.toISOString(),
    endedAt: input.endedAt.toISOString(),
    locale: input.locale,
    appVersion: input.appVersion,
    exercises: input.exercises,
    totals: computeTotals(input.exercises),
    skeleton:
      input.frames.length >= 2
        ? compressTrack(input.frames, input.segments, input.aspect)
        : null,
    video: input.video,
  };
}

/** Quality is weighted by reps, so a 1-rep exercise counts less than a set of ten. */
export function computeTotals(exercises: ExerciseRecord[]): SessionTotals {
  let reps = 0;
  let durationMs = 0;
  let qualitySum = 0;
  let ratedReps = 0;
  let exercisesDone = 0;

  for (const ex of exercises) {
    const s = ex.summary;
    if (!s) continue;
    reps += s.reps;
    durationMs += s.durationMs;
    if (s.reps > 0) exercisesDone++;
    if (s.quality !== null && s.reps > 0) {
      qualitySum += s.quality * s.reps;
      ratedReps += s.reps;
    }
  }

  return {
    reps,
    quality: ratedReps ? Math.round(qualitySum / ratedReps) : null,
    durationMs,
    exercisesDone,
    exercisesPlanned: exercises.length,
  };
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

export function compressTrack(
  frames: Frame[],
  segments: SkeletonTrack['segments'],
  aspect: number,
  fps = TRACK_FPS,
): SkeletonTrack {
  const minGap = 1000 / fps - 2;
  const out: SkeletonTrack['frames'] = [];
  let lastT = -Infinity;

  for (const f of frames) {
    if (f.t - lastT < minGap) continue;
    lastT = f.t;
    const p: number[] = [];
    for (const i of KEPT_LANDMARKS) {
      const lm = f.landmarks[i];
      p.push(lm ? round3(lm.x) : 0, lm ? round3(lm.y) : 0, lm ? round3(lm.visibility) : 0);
    }
    out.push({ t: Math.round(f.t), p });
  }

  return { fps, aspect, indices: [...KEPT_LANDMARKS], frames: out, segments };
}

const HIDDEN: Landmark = { x: 0, y: 0, z: 0, visibility: 0 };

/** Back to full 33-landmark frames; dropped landmarks are invisible. */
export function inflateTrack(track: SkeletonTrack): Frame[] {
  return track.frames.map((f) => {
    const landmarks: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => HIDDEN);
    track.indices.forEach((idx, k) => {
      landmarks[idx] = { x: f.p[k * 3]!, y: f.p[k * 3 + 1]!, z: 0, visibility: f.p[k * 3 + 2]! };
    });
    return { t: f.t, landmarks };
  });
}

/** Where each counted rep starts on the track's timeline, ms from its first frame. */
export function repMarkers(record: SessionRecord): number[] {
  const track = record.skeleton;
  if (!track || track.frames.length === 0) return [];
  const t0 = track.frames[0]!.t;
  const out: number[] = [];
  for (const seg of track.segments) {
    const s = record.exercises[seg.exerciseIndex]?.summary;
    if (!s) continue;
    for (const rep of s.repLog) out.push(seg.startT + rep.atMs - t0);
  }
  return out.sort((a, b) => a - b);
}

export interface Highlight {
  exerciseIndex: number;
  /** Track time window, absolute ms (same clock as track frames). */
  fromT: number;
  toT: number;
  quality: number;
  peakDeg: number;
}

/**
 * The best repetition of each exercise — what goes into the shareable clip.
 * Best = highest quality; ties go to the larger range.
 */
export function bestReps(record: SessionRecord): Highlight[] {
  const track = record.skeleton;
  if (!track) return [];
  const out: Highlight[] = [];
  for (const seg of track.segments) {
    const s = record.exercises[seg.exerciseIndex]?.summary;
    if (!s || s.repLog.length === 0) continue;
    const best = [...s.repLog].sort((a, b) => b.quality - a.quality || b.peakDeg - a.peakDeg)[0]!;
    const start = seg.startT + best.atMs;
    out.push({
      exerciseIndex: seg.exerciseIndex,
      fromT: start - 400,
      toT: start + best.durationMs + 600,
      quality: best.quality,
      peakDeg: best.peakDeg,
    });
  }
  return out;
}

/** Frames of `frames` whose time falls inside [fromT, toT]. */
export function sliceFrames(frames: Frame[], fromT: number, toT: number): Frame[] {
  return frames.filter((f) => f.t >= fromT && f.t <= toT);
}

export function newSessionId(now = new Date()): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `s_${now.getTime().toString(36)}_${rand}`;
}
