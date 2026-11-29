import {
  jointChain,
  landmarkIndex,
  type BodyPart,
  type Frame,
  type Side,
} from '@kine/shared';
import { angleDeg, segmentTiltFromVerticalDeg, type Point2 } from './math';
import type { SignalSpec } from './definition';

/** Below this (smoothed) visibility a landmark is treated as a guess. */
export const TRUST_VISIBILITY = 0.5;

export function point(frame: Frame, part: BodyPart, side: Side): Point2 | null {
  const lm = frame.landmarks[landmarkIndex(part, side)];
  return lm ? { x: lm.x, y: lm.y } : null;
}

/** Like `point`, but null when the model is only guessing where the part is. */
export function visiblePoint(
  frame: Frame,
  part: BodyPart,
  side: Side,
  minVisibility = TRUST_VISIBILITY,
): Point2 | null {
  const lm = frame.landmarks[landmarkIndex(part, side)];
  return lm && lm.visibility >= minVisibility ? { x: lm.x, y: lm.y } : null;
}

/**
 * The three points an angle at `joint` is measured from: a (proximal), b (the
 * joint), c (distal). Shared by the rep counter and the on-screen gauge so the
 * gauge always shows exactly the angle that is being counted.
 */
export function jointGeometry(
  frame: Frame,
  joint: BodyPart,
  side: Side,
): { a: Point2; b: Point2; c: Point2 } | null {
  const [proximal, distal] = jointChain(joint);
  const b = point(frame, joint, side);
  const c = point(frame, distal, side);
  if (!b || !c) return null;

  let a = point(frame, proximal, side);
  // The shoulder angle is measured against the trunk (hip -> shoulder). A
  // seated patient behind a table, or a phone that crops at the waist, hides
  // the hip, and MediaPipe then GUESSES it — often far off. Measure against
  // the vertical instead: for someone sitting upright it is the same axis.
  if (joint === 'shoulder' && !visiblePoint(frame, proximal, side)) {
    a = { x: b.x, y: b.y + 0.2 };
  }
  if (!a) return null;
  return { a, b, c };
}

export function jointAngle(frame: Frame, joint: BodyPart, side: Side): number | null {
  const g = jointGeometry(frame, joint, side);
  return g ? angleDeg(g.a, g.b, g.c) : null;
}

/** The single scalar the rep detector tracks for this exercise. */
export function computeSignal(frame: Frame, spec: SignalSpec, side: Side): number | null {
  switch (spec.type) {
    case 'jointAngle':
      return jointAngle(frame, spec.joint, side);
    case 'segmentTilt': {
      const from = point(frame, spec.from, side);
      const to = point(frame, spec.to, side);
      if (!from || !to) return null;
      return segmentTiltFromVerticalDeg(from, to);
    }
  }
}
