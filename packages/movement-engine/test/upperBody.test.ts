import { describe, expect, it } from 'vitest';
import {
  ExerciseSession,
  computeSignal,
  generateSeatedArmSequence,
  skeletonSeatedFront,
  mulberry32,
  type RepSpec,
  type SeatedArmMotion,
  type SeatedArms,
} from '@kine/movement-engine';
import { getExercise } from '@kine/exercise-library';
import type { EngineEvent, Frame } from '@kine/shared';

const ABDUCTION = getExercise('seated_shoulder_abduction');
const OVERHEAD = getExercise('seated_overhead_reach');
const ELBOW = getExercise('seated_elbow_flexion');

function reps(count: number, peakDeg: number, durationMs = 3500, holdMs = 600): RepSpec[] {
  return Array.from({ length: count }, () => ({ peakDeg, durationMs, holdMs }));
}

function run(
  def: typeof ABDUCTION,
  motion: SeatedArmMotion,
  spec: RepSpec[],
  extra: {
    noise?: number;
    seed?: number;
    torsoTiltDeg?: number;
    leadInMs?: number;
    arms?: SeatedArms;
    hideHips?: boolean;
    rightArmScale?: number;
  } = {},
) {
  const { frames } = generateSeatedArmSequence({
    motion,
    reps: spec,
    noise: extra.noise ?? 0.004,
    seed: extra.seed ?? 3,
    ...(extra.torsoTiltDeg !== undefined ? { torsoTiltDeg: extra.torsoTiltDeg } : {}),
    ...(extra.leadInMs !== undefined ? { leadInMs: extra.leadInMs } : {}),
    ...(extra.arms !== undefined ? { arms: extra.arms } : {}),
    ...(extra.hideHips !== undefined ? { hideHips: extra.hideHips } : {}),
    ...(extra.rightArmScale !== undefined ? { rightArmScale: extra.rightArmScale } : {}),
  });
  const session = new ExerciseSession(def);
  const events: EngineEvent[] = [];
  for (const f of frames) events.push(...session.push(f));
  return { session, events, count: events.filter((e) => e.kind === 'rep').length };
}

describe('seated upper-body exercises never need the legs', () => {
  it.each([ABDUCTION, OVERHEAD, ELBOW])('$id requires no leg landmark', (def) => {
    for (const leg of ['knee', 'ankle', 'heel', 'foot'] as const) {
      expect(def.requiredParts).not.toContain(leg);
    }
    expect(def.camera.view).toBe('front');
  });
});

describe('the synthetic seated patient measures what it claims', () => {
  const frame = (motion: SeatedArmMotion, deg: number): Frame => ({
    t: 0,
    landmarks: skeletonSeatedFront(motion, deg, mulberry32(1)),
  });

  it('reads shoulder height as roughly 90 degrees at the shoulder', () => {
    const a = computeSignal(frame('shoulder', 90), ABDUCTION.signal, 'left')!;
    expect(a).toBeGreaterThan(85);
    expect(a).toBeLessThan(100);
  });

  it('reads hanging arms as a small shoulder angle', () => {
    expect(computeSignal(frame('shoulder', 5), ABDUCTION.signal, 'left')!).toBeLessThan(20);
  });

  it('reads a front-view elbow as straight below 90 degrees of flexion and closed above it', () => {
    expect(computeSignal(frame('elbow', 0), ELBOW.signal, 'left')!).toBeGreaterThan(160);
    expect(computeSignal(frame('elbow', 140), ELBOW.signal, 'left')!).toBeLessThan(40);
  });
});

describe('side arm raises (seated_shoulder_abduction)', () => {
  it('counts ten raises to shoulder height', () => {
    expect(run(ABDUCTION, 'shoulder', reps(10, 90)).count).toBe(10);
  });

  it('counts raises that stop a little short of shoulder height', () => {
    expect(run(ABDUCTION, 'shoulder', reps(6, 78), { seed: 8 }).count).toBe(6);
  });

  it('does not count small half-movements', () => {
    expect(run(ABDUCTION, 'shoulder', reps(6, 45)).count).toBe(0);
  });

  it('counts nothing while the patient sits still', () => {
    const r = run(ABDUCTION, 'shoulder', [], { leadInMs: 12000, noise: 0.006 });
    expect(r.count).toBe(0);
  });

  it('reminds the patient to sit tall when they lean sideways', () => {
    const r = run(ABDUCTION, 'shoulder', reps(4, 90), { torsoTiltDeg: 24 });
    expect(r.events.some((e) => e.kind === 'formCue' && e.ruleId === 'torso_lean')).toBe(true);
  });

  it('still counts every raise when the patient leans', () => {
    expect(run(ABDUCTION, 'shoulder', reps(5, 90), { torsoTiltDeg: 24 }).count).toBe(5);
  });

  it('stays quiet about posture when the patient sits upright', () => {
    const r = run(ABDUCTION, 'shoulder', reps(6, 90));
    expect(r.events.filter((e) => e.kind === 'formCue')).toHaveLength(0);
  });
});

describe('overhead reach (seated_overhead_reach)', () => {
  it('counts ten full reaches overhead', () => {
    expect(run(OVERHEAD, 'shoulder', reps(10, 165, 4500)).count).toBe(10);
  });

  it('does not count a raise that only reaches shoulder height', () => {
    expect(run(OVERHEAD, 'shoulder', reps(6, 90)).count).toBe(0);
  });
});

describe('elbow bends (seated_elbow_flexion)', () => {
  it('counts ten full elbow bends', () => {
    expect(run(ELBOW, 'elbow', reps(10, 140, 3000, 400)).count).toBe(10);
  });

  it('counts bends with noisier tracking', () => {
    expect(run(ELBOW, 'elbow', reps(8, 140, 3000, 400), { noise: 0.006, seed: 21 }).count).toBe(8);
  });

  it('does not count a bend that never brings the hand above the elbow', () => {
    expect(run(ELBOW, 'elbow', reps(6, 60, 3000, 400)).count).toBe(0);
  });

  it('counts nothing while the arms rest', () => {
    expect(run(ELBOW, 'elbow', [], { leadInMs: 12000, noise: 0.006 }).count).toBe(0);
  });
});

/**
 * The bug a tester hit on the live demo: the engine locked onto ONE arm within
 * the first second (a coin flip, facing the camera), so raising the other arm
 * counted nothing. Rehab is often one arm only — the operated shoulder.
 */
describe.each([
  ['side arm raises', ABDUCTION, 'shoulder' as const, () => reps(10, 90)],
  ['overhead reach', OVERHEAD, 'shoulder' as const, () => reps(10, 165, 4500)],
  ['elbow bends', ELBOW, 'elbow' as const, () => reps(10, 140, 3000, 400)],
])('%s count whichever arm moves', (_name, def, motion, spec) => {
  it.each(['left', 'right', 'alternate', 'both'] as const)('%s arm(s): 10 movements, 10 reps', (arms) => {
    expect(run(def, motion, spec(), { arms }).count).toBe(10);
  });

  it('reports which arm did each rep', () => {
    const sides = (arms: SeatedArms) =>
      run(def, motion, spec().slice(0, 4), { arms }).events.flatMap((e) =>
        e.kind === 'rep' ? [e.side] : [],
      );
    expect(sides('left')).toEqual(['left', 'left', 'left', 'left']);
    expect(sides('right')).toEqual(['right', 'right', 'right', 'right']);
    expect(sides('alternate')).toEqual(['left', 'right', 'left', 'right']);
    expect(sides('both')).toEqual(['both', 'both', 'both', 'both']);
  });

  it('summarises reps per arm', () => {
    const { session } = run(def, motion, spec().slice(0, 6), { arms: 'alternate' });
    expect(session.summary().perSide).toMatchObject({
      left: { reps: 3 },
      right: { reps: 3 },
    });
  });
});

describe('arm exercises do not need the hips in the picture', () => {
  it('counts side raises with the hips hidden behind a table', () => {
    const r = run(ABDUCTION, 'shoulder', reps(8, 90), { hideHips: true });
    expect(r.count).toBe(8);
    expect(r.events.some((e) => e.kind === 'visibility' && !e.ok)).toBe(false);
  });

  it('counts overhead reaches with the hips hidden', () => {
    expect(run(OVERHEAD, 'shoulder', reps(6, 165, 4500), { hideHips: true }).count).toBe(6);
  });

  it('does not nag about posture from guessed hip positions', () => {
    const r = run(ABDUCTION, 'shoulder', reps(6, 90), { hideHips: true });
    expect(r.events.filter((e) => e.kind === 'formCue')).toHaveLength(0);
  });
});

describe('a movement that reached the target is never called too small', () => {
  it('says "slower" for raises that are too fast to count', () => {
    const r = run(ABDUCTION, 'shoulder', reps(4, 90, 650, 200));
    expect(r.count).toBe(0);
    expect(r.events.some((e) => e.kind === 'rejectedRep' && e.reason === 'tooFast')).toBe(true);
    expect(r.events.some((e) => e.kind === 'partialRep')).toBe(false);
  });

  it('still asks for more range when the target was genuinely not reached', () => {
    const r = run(ABDUCTION, 'shoulder', reps(4, 55));
    expect(r.events.some((e) => e.kind === 'partialRep')).toBe(true);
    expect(r.events.some((e) => e.kind === 'rejectedRep')).toBe(false);
  });
});

describe('raising both arms evenly', () => {
  const uneven = (e: EngineEvent) => e.kind === 'formCue' && e.ruleId === 'arms_uneven';

  it('suggests matching heights when one arm lags well behind', () => {
    // Left to 90, right only to ~55.
    const r = run(ABDUCTION, 'shoulder', reps(4, 90), { rightArmScale: 0.6 });
    expect(r.events.some(uneven)).toBe(true);
    expect(r.count).toBe(4);
  });

  it.each(['left', 'right', 'alternate'] as const)(
    'never fires when the patient works one arm on purpose (%s)',
    (arms) => {
      expect(run(ABDUCTION, 'shoulder', reps(6, 90), { arms }).events.some(uneven)).toBe(false);
    },
  );

  it('stays quiet when both arms rise together', () => {
    expect(run(ABDUCTION, 'shoulder', reps(6, 90)).events.some(uneven)).toBe(false);
  });
});
