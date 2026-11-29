import { describe, expect, it } from 'vitest';
import { ExerciseSession, generateSeatedArmSequence } from '@kine/movement-engine';
import { getExercise } from '@kine/exercise-library';
import type { ExerciseRecord, Frame } from '@kine/shared';
import {
  KEPT_LANDMARKS,
  bestReps,
  buildRecord,
  compressTrack,
  computeTotals,
  inflateTrack,
  repMarkers,
} from '../src/store/record';

const ABD = getExercise('seated_shoulder_abduction');

function realExercise(reps: number) {
  const { frames } = generateSeatedArmSequence({
    motion: 'shoulder',
    reps: Array.from({ length: reps }, () => ({ peakDeg: 90, durationMs: 3500, holdMs: 600 })),
    noise: 0.003,
    seed: 5,
  });
  const s = new ExerciseSession(ABD);
  for (const f of frames) s.push(f);
  return { frames, summary: s.summary() };
}

function ex(summary: ExerciseRecord['summary'], targetReps = 10): ExerciseRecord {
  return { exerciseId: ABD.id, exerciseVersion: 1, clinicalStatus: 'draft', targetReps, summary };
}

describe('session totals', () => {
  it('weights quality by reps and counts exercises actually done', () => {
    const a = realExercise(6).summary;
    const totals = computeTotals([
      ex({ ...a, reps: 9, quality: 90 }),
      ex({ ...a, reps: 1, quality: 40 }),
      ex(null),
    ]);
    expect(totals.reps).toBe(10);
    expect(totals.quality).toBe(85);
    expect(totals.exercisesDone).toBe(2);
    expect(totals.exercisesPlanned).toBe(3);
  });

  it('has no quality when nothing was counted', () => {
    expect(computeTotals([ex(null), ex(null)]).quality).toBeNull();
  });
});

describe('skeleton track', () => {
  const frames: Frame[] = realExercise(3).frames;

  it('keeps about 15 frames per second and only the landmarks a replay needs', () => {
    const track = compressTrack(frames, [{ exerciseIndex: 0, startT: frames[0]!.t }], 16 / 9);
    const seconds = (frames.at(-1)!.t - frames[0]!.t) / 1000;
    expect(track.frames.length).toBeGreaterThan(seconds * 13);
    expect(track.frames.length).toBeLessThan(seconds * 17);
    expect(track.frames[0]!.p).toHaveLength(KEPT_LANDMARKS.length * 3);
  });

  it('round-trips positions to within a millimetre of the frame', () => {
    const track = compressTrack(frames, [], 1);
    const back = inflateTrack(track);
    const src = frames[0]!.landmarks[13]!;
    const got = back[0]!.landmarks[13]!;
    expect(Math.abs(got.x - src.x)).toBeLessThan(0.001);
    expect(Math.abs(got.y - src.y)).toBeLessThan(0.001);
    // Dropped landmarks come back invisible, so they are never drawn.
    expect(back[0]!.landmarks[5]!.visibility).toBe(0);
  });

  it('survives a JSON round trip (what IndexedDB stores)', () => {
    const { frames: f, summary } = realExercise(2);
    const rec = buildRecord({
      id: 'x',
      startedAt: new Date(0),
      endedAt: new Date(60000),
      locale: 'fr',
      appVersion: 'test',
      exercises: [ex(summary)],
      frames: f,
      segments: [{ exerciseIndex: 0, startT: f[0]!.t }],
      aspect: 4 / 3,
      video: null,
    });
    expect(JSON.parse(JSON.stringify(rec))).toEqual(rec);
    // A 2-rep exercise stays small.
    expect(JSON.stringify(rec).length).toBeLessThan(120_000);
  });
});

describe('replay helpers', () => {
  const { frames, summary } = realExercise(4);
  const rec = buildRecord({
    id: 'r',
    startedAt: new Date(0),
    endedAt: new Date(1),
    locale: 'fr',
    appVersion: 'test',
    exercises: [ex(summary)],
    frames,
    segments: [{ exerciseIndex: 0, startT: frames[0]!.t }],
    aspect: 4 / 3,
    video: null,
  });

  it('places one marker per counted rep, in order, inside the replay', () => {
    const marks = repMarkers(rec);
    expect(marks).toHaveLength(summary.reps);
    const length = frames.at(-1)!.t - frames[0]!.t;
    for (const m of marks) {
      expect(m).toBeGreaterThanOrEqual(0);
      expect(m).toBeLessThan(length);
    }
    expect([...marks].sort((a, b) => a - b)).toEqual(marks);
  });

  it('picks one best rep per exercise, a few seconds long', () => {
    const best = bestReps(rec);
    expect(best).toHaveLength(1);
    expect(best[0]!.toT - best[0]!.fromT).toBeGreaterThan(2000);
    expect(best[0]!.toT - best[0]!.fromT).toBeLessThan(8000);
  });
});
