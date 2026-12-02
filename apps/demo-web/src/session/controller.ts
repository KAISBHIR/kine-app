import {
  countWord,
  exerciseName,
  landmarkIndex,
  say,
  type BodyPart,
  type EngineEvent,
  type ExerciseRecord,
  type Frame,
  type SessionRecord,
  type SessionSummary,
  type Side,
  type SkeletonTrack,
} from '@kine/shared';
import {
  ExerciseSession,
  PoseSmoother,
  cleanReps,
  computeSignal,
  generateSeatedArmSequence,
  type ExerciseDefinition,
} from '@kine/movement-engine';
import { getExercise } from '@kine/exercise-library';
import { LandmarkRecorder, MockPoseSource } from '@kine/pose-source';
import { WebPoseSource, type PoseModel } from '@kine/pose-source/web';
import { els } from '../app/dom';
import { CAMERA_STAGES, onScreenChange, setStage, showScreen, stage } from '../app/router';
import { isSeatedFront, partialCueKey, showsAngle } from '../app/exercise';
import { exerciseIllustration } from '../illustrations';
import { getLocale, t } from '../i18n';
import type { ProgramItem } from '../profile';
import { downloadFixture } from '../recorder';
import { buildGauge, drawSkeleton, fitOverlay } from '../skeleton';
import { buildRecord, newSessionId } from '../store/record';
import { SessionVideoRecorder } from '../videoRecorder';
import { voice } from '../voice';
import { account } from '../patient/account';
import {
  bumpCounter,
  hideCaption,
  hideCue,
  hideSetupGuide,
  renderDots,
  setSetupCountdown,
  setStatus,
  showCue,
  showSetupGuide,
  speak,
  updateSetupGuide,
  SEEN_VISIBILITY,
} from './hud';

import { APP_VERSION } from '../version';
export { APP_VERSION };

/** Time the body must stay in frame before counting starts — shown as 3-2-1. */
const SETUP_STABLE_MS = 1800;
/** Minimum gap between two "go a little further" / "slower" prompts. */
const PARTIAL_CUE_COOLDOWN_MS = 7000;
/** Seconds of rest between two exercises before the next one starts by itself. */
export const REST_SECONDS = 20;

const params = new URLSearchParams(location.search);
/**
 * `?mock` replaces the camera with the engine's synthetic patient. Test-only:
 * it lets the whole programme flow run end to end with nobody in front of
 * the camera.
 */
export const MOCK_POSE = params.has('mock');
/** `?model=lite` forces the light pose model (very old phones). Default: full. */
const POSE_MODEL: PoseModel = params.get('model') === 'lite' ? 'lite' : 'full';
/** `?dev` shows the fixture recorder — a developer tool, never for a patient. */
const DEV = params.has('dev');

export type Mode = 'session' | 'calibrate';
export type Origin = 'home' | 'idle';

export interface SessionHooks {
  /** A session finished. The video blob (consented only) arrives a moment later. */
  onFinished(record: SessionRecord, video: Promise<Blob | null>): void;
  /** A calibration run finished. */
  onCalibrated(frames: Frame[], def: ExerciseDefinition): void;
  /** The camera could not start. */
  onStartFailed(origin: Origin, error: unknown): void;
}

/** Everything about the run in progress. Reset at every start. */
interface Run {
  mode: Mode;
  origin: Origin;
  program: ProgramItem[];
  index: number;
  def: ExerciseDefinition;
  session: ExerciseSession | null;
  /** One entry per programme item reached; null = never started. */
  results: Array<SessionSummary | null>;
  startedAt: Date;
  frames: Frame[];
  segments: SkeletonTrack['segments'];
  replayShift: number;
  lastReplayT: number | null;
  rebaseReplay: boolean;
  calFrames: Frame[];
  aspect: number;
  wantsVideo: boolean;
  setupGoodSince: number | null;
  lastPartialCueAt: number;
  trackingOk: boolean;
  restTimer: number;
  restRemaining: number;
}

let hooks: SessionHooks | null = null;
let run: Run | null = null;
let source: WebPoseSource | MockPoseSource | null = null;
let displaySmoother = newDisplaySmoother();
const ctx = els.overlay.getContext('2d')!;
const recorder = new LandmarkRecorder();
const videoRecorder = new SessionVideoRecorder();

// FPS is measured rather than assumed: it is the first number to look at when
// rep detection misbehaves on a particular phone.
let fpsWindow: number[] = [];
let lastFrameT = 0;
let debugVisible = false;

export function configureSession(h: SessionHooks): void {
  hooks = h;
  els.btnRecord.hidden = !DEV;
  els.btnStop.addEventListener('click', () => finish());
  els.btnSkip.addEventListener('click', () => completeExercise());
  els.btnBetweenGo.addEventListener('click', () => startNextExercise());
  els.btnDebug.addEventListener('click', () => {
    debugVisible = !debugVisible;
    els.debug.hidden = !debugVisible;
  });
  els.btnRecord.addEventListener('click', () => toggleRecording());
  window.addEventListener('resize', () => fitOverlay(els.video, els.overlay));

  onScreenChange((next) => {
    if (next !== 'between' && run) clearInterval(run.restTimer);
    if (next !== 'between') els.between.hidden = true;
    // Leaving the camera for anything but the summary: stop everything.
    if (!CAMERA_STAGES.has(next) && next !== 'done' && next !== 'calibrated') stopAll();
  });
}

/**
 * The skeleton drawn on screen is lightly smoothed so it looks calm rather
 * than jittery. The high beta keeps it from trailing behind a moving arm. The
 * engine smooths separately; this only affects what the patient sees.
 */
function newDisplaySmoother(): PoseSmoother {
  return new PoseSmoother({ minCutoff: 1.0, beta: 8, dCutoff: 1.0 });
}

/**
 * The synthetic patient never stands in for a real one: for a signed-in
 * patient of a centre it needs `?dev` too, and its sessions are tagged.
 */
function useMock(): boolean {
  return MOCK_POSE && (account() === null || DEV);
}

function createSource(def: ExerciseDefinition): WebPoseSource | MockPoseSource {
  displaySmoother = newDisplaySmoother();
  if (!useMock()) {
    return new WebPoseSource({ video: els.video, facingMode: 'user', model: POSE_MODEL });
  }
  return new MockPoseSource({ frames: mockFrames(def), speed: 6, loop: true });
}

/** A synthetic patient doing the current exercise (approximately, for legs). */
function mockFrames(exercise: ExerciseDefinition): Frame[] {
  const sig = exercise.signal;
  if (sig.type === 'jointAngle' && (sig.joint === 'shoulder' || sig.joint === 'elbow')) {
    const peakDeg = sig.joint === 'elbow' ? 140 : exercise.rom.goalPeakDeg;
    const reps = Array.from({ length: 60 }, (_, i) => ({
      peakDeg: peakDeg - (i % 3) * 4,
      durationMs: 3500,
      holdMs: 600,
    }));
    return generateSeatedArmSequence({
      motion: sig.joint,
      reps,
      noise: 0.004,
      seed: 7,
      arms: sig.joint === 'shoulder' ? 'alternate' : 'both',
    }).frames;
  }
  return cleanReps(60, 165, 4000, { noise: 0.004, seed: 7 }).frames;
}

function stepBackMessage(def: ExerciseDefinition): string {
  return t(isSeatedFront(def) ? 'status.showUpperBody' : 'status.stepBack');
}

// --- lifecycle -----------------------------------------------------------

export async function startRun(opts: {
  mode: Mode;
  origin: Origin;
  program: ProgramItem[];
  wantsVideo: boolean;
}): Promise<void> {
  const first = getExercise(opts.program[0]!.exerciseId);
  run = {
    mode: opts.mode,
    origin: opts.origin,
    program: opts.program,
    index: 0,
    def: first,
    session: null,
    results: [],
    startedAt: new Date(),
    frames: [],
    segments: [],
    replayShift: 0,
    lastReplayT: null,
    rebaseReplay: true,
    calFrames: [],
    aspect: 4 / 3,
    wantsVideo: opts.mode === 'session' && opts.wantsVideo,
    setupGoodSince: null,
    lastPartialCueAt: -Infinity,
    trackingOk: true,
    restTimer: 0,
    restRemaining: 0,
  };
  fpsWindow = [];

  loadExercise(0);
  setStatus(t('status.preparing'), '');
  showScreen('setup');

  const src = createSource(run.def);
  source = src;
  src.onFrame(onFrame);
  src.onError((e) => setStatus(t('status.cameraError', { message: e.message }), 'lost'));

  try {
    await src.start();
    fitOverlay(els.video, els.overlay);
    if (els.video.videoWidth && els.video.videoHeight) {
      run.aspect = els.video.videoWidth / els.video.videoHeight;
    }
    speak(run.def.camera.setupCueKey, { caption: false });
    // The pose source only emits a frame once it finds a body. Without this,
    // someone off to the side sees "Getting ready…" forever.
    if (stage() === 'setup' && run.setupGoodSince === null) {
      setStatus(stepBackMessage(run.def), 'lost');
    }
    if (run.wantsVideo) {
      const stream = src instanceof WebPoseSource ? src.mediaStream : null;
      run.wantsVideo = stream !== null && videoRecorder.start(stream);
    }
  } catch (e) {
    const origin = run.origin;
    stopAll();
    hooks?.onStartFailed(origin, e);
  }
}

/** Points the engine and the HUD at exercise `index` of the programme. */
function loadExercise(index: number): void {
  const r = run!;
  r.index = index;
  const item = r.program[index]!;
  r.def = getExercise(item.exerciseId);
  r.session = r.mode === 'session' ? new ExerciseSession(r.def) : null;
  r.setupGoodSince = null;
  r.lastPartialCueAt = -Infinity;
  r.trackingOk = true;
  r.rebaseReplay = true;

  els.repDone.textContent = r.mode === 'session' ? '0' : '—';
  els.repTarget.textContent = String(item.targetReps);
  els.repOf.hidden = r.mode === 'calibrate';
  els.counterUnit.hidden = r.mode === 'session';

  const set = item.set ? ` · ${t('session.set', { n: item.set.n, of: item.set.of })}` : '';
  const name = exerciseName(r.def.nameKey, getLocale()) + set;
  els.hudExercise.hidden = r.mode !== 'session';
  els.hudExercise.textContent =
    r.program.length > 1
      ? `${t('session.exerciseOf', { n: index + 1, total: r.program.length })} · ${name}`
      : name;
  els.btnSkip.hidden = !(r.mode === 'session' && index < r.program.length - 1);
  renderDots(r.program.length, index, r.mode === 'session');
  hideCue();
  hideCaption();
  showSetupGuide(r.def);
  updateSetupGuide(null);
}

/**
 * Closes the current exercise — target reached, or the patient tapped "Next" —
 * and either moves to the rest card or ends the whole run.
 */
function completeExercise(): void {
  const s = stage();
  if (!run || (s !== 'setup' && s !== 'active')) return;
  recordCurrentResult();
  if (run.index >= run.program.length - 1) {
    finish();
    return;
  }
  showBetween();
}

function recordCurrentResult(): void {
  const r = run!;
  if (r.mode !== 'session' || r.results.length > r.index) return;
  const started = r.session !== null && (stage() === 'active' || r.session.repCount > 0);
  r.results.push(started && r.session ? r.session.summary() : null);
}

function showBetween(): void {
  const r = run!;
  setStage('between');
  hideCue();
  hideSetupGuide();
  voice().stop();
  speak('cue.set_complete');

  const next = r.program[r.index + 1]!;
  const nextDef = getExercise(next.exerciseId);
  els.betweenStep.textContent = t('session.exerciseOf', { n: r.index + 2, total: r.program.length });
  els.betweenName.textContent = exerciseName(nextDef.nameKey, getLocale());
  els.betweenIllus.innerHTML = exerciseIllustration(nextDef.id);
  els.betweenReps.textContent = t('home.repsEach', { reps: next.targetReps });
  els.betweenSetup.textContent = say(nextDef.camera.setupCueKey, getLocale());
  els.between.hidden = false;
  els.btnSkip.hidden = true;
  setStatus(t('status.preparing'), '');

  r.restRemaining = REST_SECONDS;
  renderCountdown();
  clearInterval(r.restTimer);
  r.restTimer = window.setInterval(() => {
    r.restRemaining -= 1;
    if (r.restRemaining <= 0) startNextExercise();
    else renderCountdown();
  }, 1000);
}

function renderCountdown(): void {
  els.betweenCountdown.textContent = t('between.countdown', { s: run!.restRemaining });
}

function startNextExercise(): void {
  if (!run || stage() !== 'between') return;
  clearInterval(run.restTimer);
  els.between.hidden = true;
  loadExercise(run.index + 1);
  setStage('setup');
  setStatus(stepBackMessage(run.def), 'lost');
  if (useMock() && source) {
    source.stop();
    const src = createSource(run.def);
    source = src;
    src.onFrame(onFrame);
    void src.start();
  }
  speak('cue.next_exercise');
  const setupCue = run.def.camera.setupCueKey;
  setTimeout(() => {
    if (stage() === 'setup') speak(setupCue, { caption: false });
  }, 1400);
}

function onFrame(frame: Frame): void {
  const r = run;
  if (!r) return;
  measureFps(frame.t);
  recorder.push(frame);

  fitOverlay(els.video, els.overlay);
  const shown = displaySmoother.smooth(frame);
  const moving = movingSide();
  const s = stage();
  drawSkeleton(ctx, shown.landmarks, {
    highlight: limbIndices(followedSides()),
    active: moving ? limbIndices([moving]) : [],
    gauge:
      moving && s === 'active' && r.mode === 'session' && showsAngle(r.def)
        ? buildGauge(shown, r.def, moving, els.overlay)
        : null,
    degraded: !r.trackingOk,
  });

  if (s === 'setup') {
    handleSetup(frame);
  } else if (s === 'active') {
    if (r.mode === 'calibrate') {
      r.calFrames.push(frame);
      const angle = computeSignal(frame, r.def.signal, 'left');
      els.repDone.textContent = angle === null ? '—' : String(Math.round(angle));
    } else if (r.session) {
      pushReplayFrame(frame);
      for (const ev of r.session.push(frame)) handleEvent(ev);
    }
  }

  if (debugVisible) renderDebug(frame);
}

/**
 * Replay frames are re-timed so the rest between exercises does not show up
 * as a long frozen skeleton in the playback. Each exercise's start on that
 * timeline is kept, so rep markers can be placed on the scrubber.
 */
function pushReplayFrame(frame: Frame): void {
  const r = run!;
  if (r.rebaseReplay) {
    r.rebaseReplay = false;
    if (r.lastReplayT !== null) r.replayShift = frame.t - r.lastReplayT - 33;
    r.segments.push({ exerciseIndex: r.index, startT: Math.round(frame.t - r.replayShift) });
  }
  const shifted = frame.t - r.replayShift;
  r.frames.push({ ...frame, t: shifted });
  r.lastReplayT = shifted;
}

function handleSetup(frame: Frame): void {
  const r = run!;
  updateSetupGuide(frame);
  if (!bodyVisible(frame)) {
    r.setupGoodSince = null;
    setSetupCountdown(null);
    setStatus(stepBackMessage(r.def), 'lost');
    return;
  }

  r.setupGoodSince ??= frame.t;
  const held = frame.t - r.setupGoodSince;
  if (held < SETUP_STABLE_MS) {
    setSetupCountdown(Math.ceil((SETUP_STABLE_MS - held) / (SETUP_STABLE_MS / 3)));
    setStatus(t('status.holdStill'), '');
    return;
  }

  setSetupCountdown(null);
  hideSetupGuide();
  setStage('active');

  if (r.mode === 'calibrate') {
    setStatus(t('status.calibrateReady'), 'ok');
    speak('cue.setup_ready');
    return;
  }

  setStatus(t('status.ready'), 'ok');
  speak('cue.setup_ready');
  setTimeout(() => {
    if (stage() === 'active') speak('cue.start');
  }, 1400);
}

function handleEvent(ev: EngineEvent): void {
  const r = run!;
  switch (ev.kind) {
    case 'rep': {
      els.repDone.textContent = String(ev.index);
      bumpCounter();
      if (ev.index <= 15) voice().say(countWord(ev.index, getLocale()), 'count');
      if (ev.index >= r.program[r.index]!.targetReps) completeExercise();
      break;
    }

    case 'partialRep': {
      if (!cueCooldownOk()) break;
      showCue(partialCueKey(r.def));
      break;
    }

    // The patient reached the target but it could not be counted. Say why —
    // a silent miss feels like the app is broken.
    case 'rejectedRep': {
      if (!cueCooldownOk()) break;
      showCue(ev.reason === 'tooFast' ? 'cue.too_fast' : 'cue.hold_top');
      break;
    }

    case 'formCue':
      showCue(ev.cueKey);
      break;

    case 'visibility':
      r.trackingOk = ev.ok;
      if (ev.ok) {
        setStatus(t('status.ready'), 'ok');
        speak('cue.tracking_restored');
      } else {
        const legLost = ev.missing.some((p) => p === 'knee' || p === 'ankle');
        setStatus(t('status.lost'), 'lost');
        speak(legLost ? 'cue.cannot_see_leg' : 'cue.cannot_see_body');
      }
      break;

    case 'phase':
      break;
  }
}

function cueCooldownOk(): boolean {
  const now = performance.now();
  if (now - run!.lastPartialCueAt < PARTIAL_CUE_COOLDOWN_MS) return false;
  run!.lastPartialCueAt = now;
  return true;
}

export function finish(): void {
  const r = run;
  const s = stage();
  if (!r || !CAMERA_STAGES.has(s)) return;

  clearInterval(r.restTimer);
  els.between.hidden = true;
  // "Finish" mid-exercise still counts what was done in it.
  if (s === 'setup' || s === 'active') recordCurrentResult();

  // MediaRecorder.stop() must run BEFORE the camera tracks are stopped,
  // or the last buffered chunk of video can be lost.
  const video = r.wantsVideo ? videoRecorder.stop() : Promise.resolve(null);
  source?.stop();
  source = null;
  voice().stop();
  hideCue();
  hideCaption();
  if (recorder.isRecording) toggleRecording();
  run = null;

  if (r.mode === 'calibrate') {
    hooks?.onCalibrated(r.calFrames, r.def);
    return;
  }

  const exercises: ExerciseRecord[] = r.program.map((item, i) => {
    const d = getExercise(item.exerciseId);
    return {
      exerciseId: item.exerciseId,
      exerciseVersion: d.version,
      clinicalStatus: d.clinical.status,
      targetReps: item.targetReps,
      summary: r.results[i] ?? null,
    };
  });

  const record = buildRecord({
    id: newSessionId(r.startedAt),
    startedAt: r.startedAt,
    endedAt: new Date(),
    locale: getLocale(),
    appVersion: useMock() ? `${APP_VERSION}+simulated` : APP_VERSION,
    exercises,
    frames: r.frames,
    segments: r.segments,
    aspect: r.aspect,
    video: null,
  });
  hooks?.onFinished(record, video);
}

function stopAll(): void {
  if (run) clearInterval(run.restTimer);
  source?.stop();
  source = null;
  run = null;
  videoRecorder.discard();
  hideSetupGuide();
}

// --- helpers -------------------------------------------------------------

/** All required parts visible on at least one side. */
function bodyVisible(frame: Frame): boolean {
  const def = run!.def;
  const ok = (side: Side) =>
    def.requiredParts.every(
      (p) => (frame.landmarks[landmarkIndex(p, side)]?.visibility ?? 0) > SEEN_VISIBILITY,
    );
  return ok('left') || ok('right');
}

/** Sides the engine is following: both arms for front-view arm work. */
function followedSides(): Side[] {
  const session = run?.session;
  if (!session) return [];
  return session.tracksBothSides ? ['left', 'right'] : [session.side];
}

/** The limb that is out of its rest position right now, if any. */
function movingSide(): Side | null {
  const session = run?.session;
  if (!session) return null;
  const v = session.signals[session.side];
  if (v === undefined) return null;
  const def = run!.def;
  const increasing = def.rep.enterDeg > def.rep.exitDeg;
  return (increasing ? v > def.rep.exitDeg : v < def.rep.exitDeg) ? session.side : null;
}

/** Landmarks of the counted limb(s), wrist included so the whole arm lights up. */
function limbIndices(sides: Side[]): number[] {
  const parts = new Set<BodyPart>(run!.def.requiredParts);
  if (parts.has('elbow')) parts.add('wrist');
  if (parts.has('knee')) parts.add('ankle');
  return sides.flatMap((sd) => [...parts].map((p) => landmarkIndex(p, sd)));
}

function toggleRecording(): void {
  if (recorder.isRecording) {
    const note = prompt(t('record.notePrompt')) ?? '';
    downloadFixture(recorder.stop(note, navigator.userAgent));
    els.btnRecord.classList.remove('chip--recording');
    els.btnRecordLabel.textContent = t('record.start');
  } else if (run) {
    recorder.start(run.def.id);
    els.btnRecord.classList.add('chip--recording');
    els.btnRecordLabel.textContent = t('record.stop');
  }
}

function measureFps(time: number): void {
  if (lastFrameT) {
    const dt = time - lastFrameT;
    if (dt > 0) fpsWindow.push(1000 / dt);
    if (fpsWindow.length > 30) fpsWindow.shift();
  }
  lastFrameT = time;
}

function renderDebug(frame: Frame): void {
  const r = run!;
  const session = r.session;
  const side = session?.side ?? 'left';
  const angle = computeSignal(frame, r.def.signal, side);
  const sig = session?.signals ?? {};
  const fmt = (v: number | undefined) => (v === undefined ? '—' : `${v.toFixed(0)}°`);
  const loaded = source instanceof WebPoseSource ? source.loadedModel : null;
  const fps = fpsWindow.length ? fpsWindow.reduce((a, b) => a + b, 0) / fpsWindow.length : 0;

  els.debug.textContent = [
    `mode       ${r.mode}`,
    `exercice   ${r.def.id}`,
    `étape      ${stage()}`,
    `côté       ${session?.tracksBothSides ? `les deux (actif : ${side})` : side}`,
    `angle brut ${angle === null ? '—' : angle.toFixed(1) + '°'}`,
    `G / D      ${fmt(sig.left)} / ${fmt(sig.right)}`,
    `modèle     ${loaded ? `${loaded.model} (${loaded.delegate})` : useMock() ? 'mock' : '—'}`,
    `seuils     ${r.def.rep.exitDeg}° / ${r.def.rep.enterDeg}°`,
    `reps       ${session?.repCount ?? 0} / ${r.program[r.index]!.targetReps}`,
    `suivi      ${r.trackingOk ? 'ok' : 'perdu'}`,
    `visibility ${source instanceof WebPoseSource && source.modelReportsVisibility ? 'modèle' : 'heuristique'}`,
    `fps        ${fps.toFixed(1)}`,
    `vidéo      ${r.wantsVideo ? 'oui' : 'non'}`,
    `frames     ${r.frames.length}`,
  ].join('\n');
}
