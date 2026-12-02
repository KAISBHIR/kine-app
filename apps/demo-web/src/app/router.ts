import { els } from './dom';

export type Stage =
  | 'welcome'
  | 'consent'
  | 'language'
  | 'profile'
  | 'home'
  | 'idle'
  | 'setup'
  | 'active'
  | 'between'
  | 'done'
  | 'history'
  | 'calibrated';

/** Stages that show the full-screen camera. */
export const CAMERA_STAGES: ReadonlySet<Stage> = new Set(['setup', 'active', 'between']);

let current: Stage = 'language';
const listeners: Array<(next: Stage, prev: Stage) => void> = [];

export function stage(): Stage {
  return current;
}

/** Lets a module clean up when the patient leaves its screen (camera, replay…). */
export function onScreenChange(fn: (next: Stage, prev: Stage) => void): void {
  listeners.push(fn);
}

/** For transitions inside one screen (setup → active) that must not re-run cleanup. */
export function setStage(next: Stage): void {
  current = next;
  document.body.dataset.screen = next;
}

export function showScreen(next: Stage): void {
  const prev = current;
  setStage(next);
  if (!CAMERA_STAGES.has(next)) window.scrollTo(0, 0);

  els.screenWelcome.hidden = next !== 'welcome';
  els.screenConsent.hidden = next !== 'consent';
  els.screenLanguage.hidden = next !== 'language';
  els.screenProfile.hidden = next !== 'profile';
  els.screenHome.hidden = next !== 'home';
  els.screenStart.hidden = next !== 'idle';
  els.screenSession.hidden = !CAMERA_STAGES.has(next);
  els.screenDone.hidden = next !== 'done';
  els.screenHistory.hidden = next !== 'history';
  els.screenCalibrated.hidden = next !== 'calibrated';

  for (const fn of listeners) fn(next, prev);
}
