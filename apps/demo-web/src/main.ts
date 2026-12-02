import '@fontsource-variable/inter';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/noto-sans-arabic/400.css';
import '@fontsource/noto-sans-arabic/600.css';
import '@fontsource/noto-sans-arabic/700.css';
import '@fontsource/noto-sans-arabic/800.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/screens.css';
import './ring';

import { exerciseName, type Locale } from '@kine/shared';
import { listExercises } from '@kine/exercise-library';
import { els } from './app/dom';
import { showScreen, stage } from './app/router';
import { applyI18n, getLocale, loadStoredLocale, setLocale, t } from './i18n';
import { loadProfile, SEATED_EXERCISES } from './profile';
import {
  account,
  clearJoinFromUrl,
  joinTokenFromUrl,
  joinWithLink,
  refreshAccount,
  acceptConsent,
  setDemo,
  signOut,
  withdrawConsent,
} from './patient/account';
import { flushOutbox, startAutoSync } from './patient/sync';
import { configureWelcome, errorText, showWelcome } from './screens/welcome';
import { showConsent } from './screens/consent';
import { configureCalibration, showCalibration } from './screens/calibration';
import { configureHistory, showHistory } from './screens/history';
import { configureHome, goHome, plannedRun, renderHome } from './screens/home';
import { configureProfile, showProfile } from './screens/profile';
import { configureSummary, rerenderSummary, showSummary, toast } from './screens/summary';
import { configureSession, startRun, type Origin } from './session/controller';
import { requestPersistentStorage } from './store/db';
import { setVoiceLocale, voice } from './voice';
import { installErrorReporting } from './api/errors';
import { APP_VERSION } from './version';

installErrorReporting('patient', APP_VERSION);

// --- session wiring ----------------------------------------------------------

configureSession({
  onFinished: (record, video) => showSummary(record, { fresh: true, video }),
  onCalibrated: (frames, def) => showCalibration(frames, def),
  onStartFailed: (origin, error) => {
    const errorEl = origin === 'home' ? els.homeError : els.startError;
    if (origin === 'home') goHome();
    else showScreen('idle');
    errorEl.hidden = false;
    errorEl.textContent = cameraErrorMessage(error);
  },
});

function begin(mode: 'session' | 'calibrate', origin: Origin): void {
  // Called from the tap on "Start": the moment mobile browsers allow audio.
  voice().unlock();
  els.startError.hidden = true;
  els.homeError.hidden = true;
  // Home runs the patient's programme (the physio's, or the demo one);
  // Advanced runs the one exercise picked there (also all calibration uses).
  const program =
    origin === 'home' && mode === 'session'
      ? plannedRun()
      : [{ exerciseId: els.exerciseSelect.value, targetReps: Number(els.targetSelect.value) }];
  if (!program || program.length === 0) return;
  void startRun({ mode, origin, program, wantsVideo: els.videoConsent.checked });
}

function cameraErrorMessage(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return t('error.cameraDenied');
  if (name === 'NotFoundError') return t('error.cameraNotFound');
  if (!window.isSecureContext) return t('error.insecureContext');
  return e instanceof Error ? e.message : String(e);
}

// --- screens -----------------------------------------------------------------

configureProfile();
configureHome();
configureWelcome({
  onSignedIn: async () => {
    setDemo(false);
    await enterAccount(true);
  },
  onDemo: () => {
    setDemo(true);
    if (loadProfile()) goHome();
    else showProfile();
  },
});
els.btnConsentAccept.addEventListener('click', () => {
  els.btnConsentAccept.disabled = true;
  void acceptConsent()
    .then(() => enterAccount(false))
    .catch((e) => toast(errorText(e)))
    .finally(() => (els.btnConsentAccept.disabled = false));
});
els.btnConsentRefuse.addEventListener('click', () => {
  if (!confirm(t('consent.refuseConfirm'))) return;
  void signOut().then(() => showWelcome(t('consent.refused')));
});
els.btnHomeWithdraw.addEventListener('click', () => {
  if (!confirm(t('home.withdrawConfirm'))) return;
  void withdrawConsent()
    .then(() => showWelcome(t('home.withdrawn')))
    .catch((e) => toast(errorText(e)));
});
els.btnHomeSignout.addEventListener('click', () => {
  if (!confirm(t('home.signoutConfirm'))) return;
  void signOut().then(() => showWelcome());
});
configureSummary({
  onBack: () => void showHistory(),
  onNewSession: () => goHome(),
});
configureHistory({
  onBack: () => goHome(),
  onStart: () => begin('session', 'home'),
});
configureCalibration(() => showScreen('idle'));

els.btnHomeStart.addEventListener('click', () => begin('session', 'home'));
els.btnHomeAdvanced.addEventListener('click', () => showScreen('idle'));
els.btnHomeLanguage.addEventListener('click', () => showScreen('language'));
els.btnStart.addEventListener('click', () => begin('session', 'idle'));
els.btnCalibrate.addEventListener('click', () => begin('calibrate', 'idle'));
els.btnStartBack.addEventListener('click', () => goHome());
els.btnHistory.addEventListener('click', () => void showHistory());

function populateExerciseOptions(): void {
  const current = els.exerciseSelect.value;
  els.exerciseSelect.innerHTML = '';
  for (const d of listExercises().filter((x) => SEATED_EXERCISES.includes(x.id))) {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = exerciseName(d.nameKey, getLocale());
    els.exerciseSelect.append(opt);
  }
  if (current) els.exerciseSelect.value = current;
}

// --- language + theme (app bar, every screen) ----------------------------------

let warnedNoVoice = false;

function switchLocale(locale: Locale): void {
  setLocale(locale);
  applyI18n();
  populateExerciseOptions();
  setVoiceLocale(locale);
  markActiveLocale();
  // Re-render the screen the patient is on, in the new language.
  if (stage() === 'home') renderHome();
  if (stage() === 'consent') showConsent();
  if (stage() === 'history') void showHistory();
  rerenderSummary();
  // Many Android phones ship without an Arabic voice: say so once, calmly.
  setTimeout(() => {
    if (!warnedNoVoice && voice().available && !voice().hasVoiceForLocale) {
      warnedNoVoice = true;
      toast(t('voice.missing'));
    }
  }, 600);
}

function markActiveLocale(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('.langswitch__btn')) {
    b.setAttribute('aria-pressed', String(b.dataset.lang === getLocale()));
  }
}

for (const b of document.querySelectorAll<HTMLButtonElement>('.langswitch__btn')) {
  b.addEventListener('click', () => switchLocale(b.dataset.lang as Locale));
}

// The first-visit language list (also reachable from Home).
for (const btn of document.querySelectorAll<HTMLButtonElement>('.lang-btn')) {
  btn.addEventListener('click', () => {
    switchLocale(btn.dataset.lang as Locale);
    if (account() || loadProfile()) goHome();
    else showWelcome();
  });
}

const THEME_KEY = 'kine.theme.v1';
function applyTheme(theme: 'light' | 'dark'): void {
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#0f1518' : '#f3f6f7');
}
function storedTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}
document.getElementById('btn-theme')?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Private mode: the toggle still works for this visit.
  }
});

// --- boot ----------------------------------------------------------------------

/** A patient of a centre is in: their plan, and anything still waiting to be sent. */
async function enterAccount(firstTime: boolean): Promise<void> {
  const mode = await refreshAccount();
  if (mode !== 'account') {
    showWelcome(t('error.generic'));
    return;
  }
  // First sign-in on this phone: speak the language the physio chose for them.
  const me = account()!;
  if (firstTime && !loadStoredLocale() && (['fr', 'ar', 'en'] as const).includes(me.patient.locale as Locale)) {
    switchLocale(me.patient.locale as Locale);
  }
  // Nothing is sent to the centre before the patient has agreed.
  if (me.consentRequired) {
    showConsent();
    return;
  }
  goHome();
  void flushOutbox();
}

async function boot(): Promise<void> {
  applyTheme(storedTheme());
  // French is the primary language. Arabic and English are one tap away in
  // the app bar, on every screen.
  setLocale(loadStoredLocale() ?? 'fr');
  applyI18n();
  markActiveLocale();
  populateExerciseOptions();
  setVoiceLocale(getLocale());
  requestPersistentStorage();
  startAutoSync();

  // Opened from the physio's QR code / link: sign in, then forget the token.
  const token = joinTokenFromUrl();
  if (token) {
    clearJoinFromUrl();
    try {
      await joinWithLink(token);
      setDemo(false);
      await enterAccount(true);
      return;
    } catch (e) {
      showWelcome(errorText(e));
      return;
    }
  }

  const mode = await refreshAccount();
  if (mode === 'account') await enterAccount(false);
  else if (mode === 'demo') {
    if (loadProfile()) goHome();
    else showProfile();
  } else showWelcome();
}

void boot();

// Installable app that opens offline (production builds only: in development
// a service worker would cache files the dev server is still changing).
const isProduction = (import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD === true;
if (isProduction && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
