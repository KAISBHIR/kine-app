/**
 * Every element the app drives, looked up once. A missing id fails loudly at
 * startup rather than as a silent no-op the first time a patient taps it.
 */
function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as unknown as T;
}

export const els = {
  // screens
  screenLanguage: must<HTMLElement>('screen-language'),
  screenProfile: must<HTMLElement>('screen-profile'),
  screenHome: must<HTMLElement>('screen-home'),
  screenStart: must<HTMLElement>('screen-start'),
  screenSession: must<HTMLElement>('screen-session'),
  screenDone: must<HTMLElement>('screen-done'),
  screenHistory: must<HTMLElement>('screen-history'),
  screenCalibrated: must<HTMLElement>('screen-calibrated'),

  btnHistory: must<HTMLButtonElement>('btn-history'),

  // profile
  profileName: must<HTMLInputElement>('profile-name'),
  profileAge: must<HTMLInputElement>('profile-age'),
  profileArea: must<HTMLFieldSetElement>('profile-area'),
  profilePrescriber: must<HTMLSelectElement>('profile-prescriber'),
  btnProfileContinue: must<HTMLButtonElement>('btn-profile-continue'),
  btnProfileBack: must<HTMLButtonElement>('btn-profile-back'),

  // home
  homeGreeting: must<HTMLElement>('home-greeting'),
  homeProgram: must<HTMLOListElement>('home-program'),
  homeSessionInfo: must<HTMLElement>('home-session-info'),
  homeTip: must<HTMLElement>('home-tip'),
  homeLast: must<HTMLButtonElement>('home-last'),
  homeLastTitle: must<HTMLElement>('home-last-title'),
  homeLastMeta: must<HTMLElement>('home-last-meta'),
  homeLastQuality: must<HTMLElement>('home-last-quality'),
  homeError: must<HTMLElement>('home-error'),
  videoConsent: must<HTMLInputElement>('video-consent'),
  btnHomeStart: must<HTMLButtonElement>('btn-home-start'),
  btnHomeAdvanced: must<HTMLButtonElement>('btn-home-advanced'),
  btnHomeEditProfile: must<HTMLButtonElement>('btn-home-edit-profile'),
  btnHomeLanguage: must<HTMLButtonElement>('btn-home-language'),

  // advanced
  exerciseSelect: must<HTMLSelectElement>('exercise-select'),
  targetSelect: must<HTMLSelectElement>('target-select'),
  btnStart: must<HTMLButtonElement>('btn-start'),
  btnCalibrate: must<HTMLButtonElement>('btn-calibrate'),
  btnStartBack: must<HTMLButtonElement>('btn-start-back'),
  startError: must<HTMLElement>('start-error'),

  // camera session
  video: must<HTMLVideoElement>('video'),
  overlay: must<HTMLCanvasElement>('overlay'),
  hudExercise: must<HTMLElement>('hud-exercise'),
  hudDots: must<HTMLElement>('hud-dots'),
  ringWrap: must<HTMLElement>('ring-wrap'),
  repDone: must<HTMLElement>('rep-done'),
  repOf: must<HTMLElement>('rep-of'),
  repTarget: must<HTMLElement>('rep-target'),
  counterUnit: must<HTMLElement>('counter-unit'),
  status: must<HTMLElement>('status'),
  statusText: must<HTMLElement>('status-text'),
  caption: must<HTMLElement>('caption'),
  setupGuide: must<HTMLElement>('setup-guide'),
  setupChecks: must<HTMLElement>('setup-checks'),
  setupCount: must<HTMLElement>('setup-count'),
  cue: must<HTMLElement>('cue'),
  cueText: must<HTMLElement>('cue-text'),
  btnRecord: must<HTMLButtonElement>('btn-record'),
  btnRecordLabel: must<HTMLElement>('btn-record-label'),
  btnDebug: must<HTMLButtonElement>('btn-debug'),
  btnSkip: must<HTMLButtonElement>('btn-skip'),
  btnStop: must<HTMLButtonElement>('btn-stop'),
  debug: must<HTMLElement>('debug'),
  between: must<HTMLElement>('between'),
  betweenStep: must<HTMLElement>('between-step'),
  betweenName: must<HTMLElement>('between-name'),
  betweenIllus: must<HTMLElement>('between-illus'),
  betweenReps: must<HTMLElement>('between-reps'),
  betweenSetup: must<HTMLElement>('between-setup'),
  betweenCountdown: must<HTMLElement>('between-countdown'),
  btnBetweenGo: must<HTMLButtonElement>('btn-between-go'),

  // summary
  doneBack: must<HTMLButtonElement>('btn-done-back'),
  doneTitle: must<HTMLElement>('done-title'),
  doneDate: must<HTMLElement>('done-date'),
  doneSaved: must<HTMLElement>('done-saved'),
  doneSavedText: must<HTMLElement>('done-saved-text'),
  qringProgress: must<SVGCircleElement>('qring-progress'),
  sumQuality: must<HTMLElement>('sum-quality'),
  sumReps: must<HTMLElement>('sum-reps'),
  sumDuration: must<HTMLElement>('sum-duration'),
  sumExdone: must<HTMLElement>('sum-exdone'),
  sumExercises: must<HTMLUListElement>('sum-exercises'),
  sumCues: must<HTMLElement>('sum-cues'),
  replayCard: must<HTMLElement>('replay-card'),
  replayCanvas: must<HTMLCanvasElement>('replay-canvas'),
  replayScrub: must<HTMLInputElement>('replay-scrub'),
  replayMarks: must<HTMLElement>('replay-marks'),
  replayTime: must<HTMLElement>('replay-time'),
  btnReplayToggle: must<HTMLButtonElement>('btn-replay-toggle'),
  btnReplaySpeed: must<HTMLButtonElement>('btn-replay-speed'),
  videoCard: must<HTMLElement>('video-card'),
  videoPlayback: must<HTMLVideoElement>('video-playback'),
  btnShare: must<HTMLButtonElement>('btn-share'),
  btnAgain: must<HTMLButtonElement>('btn-again'),
  btnDelete: must<HTMLButtonElement>('btn-delete'),

  // share sheet
  shareSheet: must<HTMLElement>('share-sheet'),
  shareStatus: must<HTMLElement>('share-status'),
  btnShareImage: must<HTMLButtonElement>('btn-share-image'),
  btnShareClip: must<HTMLButtonElement>('btn-share-clip'),
  btnShareClipMeta: must<HTMLElement>('btn-share-clip-meta'),
  btnShareCamera: must<HTMLButtonElement>('btn-share-camera'),
  btnShareText: must<HTMLButtonElement>('btn-share-text'),
  btnShareClose: must<HTMLButtonElement>('btn-share-close'),
  toast: must<HTMLElement>('toast'),

  // history
  btnHistoryBack: must<HTMLButtonElement>('btn-history-back'),
  historyTrend: must<HTMLElement>('history-trend'),
  historyList: must<HTMLElement>('history-list'),
  historyEmpty: must<HTMLElement>('history-empty'),
  btnHistoryStart: must<HTMLButtonElement>('btn-history-start'),

  // calibration
  calRest: must<HTMLElement>('cal-rest'),
  calPeak: must<HTMLElement>('cal-peak'),
  calCycles: must<HTMLElement>('cal-cycles'),
  calVerdict: must<HTMLElement>('cal-verdict'),
  calWarnings: must<HTMLElement>('cal-warnings'),
  calJson: must<HTMLElement>('cal-json'),
  calError: must<HTMLElement>('cal-error'),
  btnCalCopy: must<HTMLButtonElement>('btn-cal-copy'),
  btnCalDownload: must<HTMLButtonElement>('btn-cal-download'),
  btnCalAgain: must<HTMLButtonElement>('btn-cal-again'),
};
