import type { ExerciseDefinition } from '@kine/movement-engine';

/** Upper-body exercises are done seated, facing the phone: no legs in frame. */
export function isSeatedFront(exercise: ExerciseDefinition): boolean {
  return exercise.camera.view === 'front' && !exercise.requiredParts.includes('knee');
}

/**
 * Front-view elbow angles are a rep counter, not a measurement (the forearm
 * moves toward the camera), so no angle is shown for them.
 */
export function showsAngle(exercise: ExerciseDefinition): boolean {
  const sig = exercise.signal;
  return !(sig.type === 'jointAngle' && sig.joint === 'elbow' && exercise.camera.view === 'front');
}

/** The "go a little further" prompt that matches the body part moving. */
export function partialCueKey(exercise: ExerciseDefinition): string {
  const sig = exercise.signal;
  if (sig.type === 'jointAngle' && sig.joint === 'shoulder') return 'cue.raise_arms_further';
  if (sig.type === 'jointAngle' && sig.joint === 'elbow') return 'cue.bend_elbows_further';
  return 'cue.extend_further';
}

/** Range of motion is only charted for movements the camera actually measures. */
export function chartsRange(exercise: ExerciseDefinition): boolean {
  return showsAngle(exercise) && exercise.rep.enterDeg > exercise.rep.exitDeg;
}
