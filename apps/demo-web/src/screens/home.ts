import { getExercise } from '@kine/exercise-library';
import type { SessionRecord } from '@kine/shared';
import { els } from '../app/dom';
import { isSeatedFront } from '../app/exercise';
import { escapeHtml, formatDate, relativeDay, safeExerciseName } from '../app/format';
import { showScreen } from '../app/router';
import { exerciseIllustration } from '../illustrations';
import { getLocale, t } from '../i18n';
import { account, programRun } from '../patient/account';
import { exercisePosition, loadProfile, programForArea, type PatientProfile, type ProgramItem } from '../profile';
import { REST_SECONDS } from '../session/controller';
import { sessionStore } from '../store/db';
import { qualityClass, starsHtml } from '../ui/report';
import { showSummary } from './summary';

let lastSession: SessionRecord | null = null;

export function configureHome(): void {
  els.homeLast.addEventListener('click', () => {
    if (lastSession) showSummary(lastSession, { fresh: false });
  });
}

/** What "Commencer la séance" runs: the physio's programme, or the demo one. */
export function plannedRun(): ProgramItem[] | null {
  const me = account();
  if (me) return me.program ? programRun(me.program) : null;
  const profile = loadProfile();
  return profile ? programForArea(profile.area) : null;
}

export function goHome(): void {
  if (!account() && !loadProfile()) {
    showScreen('profile');
    return;
  }
  renderHome();
  showScreen('home');
}

export function renderHome(): void {
  const me = account();
  const profile: PatientProfile | null = me ? null : loadProfile();
  const name = me?.patient.firstName ?? profile?.name ?? '';
  els.homeGreeting.textContent = t('home.greeting', { name });

  // Account-only and demo-only controls.
  els.btnHomeSignout.hidden = !me;
  els.linkHomePrivacy.hidden = !me;
  els.linkHomePrivacy.href = `/privacy.html#${getLocale()}`;
  els.btnHomeWithdraw.hidden = !me;
  els.btnHomeEditProfile.hidden = !!me;
  els.btnHomeAdvanced.hidden = !!me;
  els.homeCenter.hidden = !me;
  if (me) els.homeCenter.textContent = t('home.followedBy', { center: me.center.name });

  const run = plannedRun();
  renderProgram(run ?? []);
  renderPlanStatus(run);
  renderFeedback();

  const all = run ?? [];
  const allSeatedFront = all.length > 0 && all.every((i) => isSeatedFront(getExercise(i.exerciseId)));
  els.homeTip.textContent = t(allSeatedFront ? 'home.setupHintSeated' : 'home.setupHint');

  // ~5 s per rep plus the rest between exercises.
  const seconds = all.reduce((sum, i) => sum + i.targetReps * 5, 0) + Math.max(0, all.length - 1) * REST_SECONDS;
  const minutes = Math.max(1, Math.round(seconds / 60));
  const distinct = new Set(all.map((i) => i.exerciseId)).size;
  els.homeSessionInfo.textContent = t('home.sessionInfo', { count: distinct, minutes });
  els.homeSessionInfo.hidden = all.length === 0;

  void renderLastSession();
}

/** Grouped back by exercise: "2 × 10 répétitions". */
function renderProgram(run: ProgramItem[]): void {
  els.homeProgram.innerHTML = '';
  const groups: Array<{ exerciseId: string; reps: number; sets: number }> = [];
  for (const item of run) {
    const last = groups.at(-1);
    if (last && last.exerciseId === item.exerciseId && item.set && item.set.n > 1) last.sets++;
    else groups.push({ exerciseId: item.exerciseId, reps: item.targetReps, sets: 1 });
  }
  for (const g of groups) {
    const li = document.createElement('li');
    li.className = 'step';
    const illus = document.createElement('span');
    illus.className = 'illus';
    illus.innerHTML = exerciseIllustration(g.exerciseId);
    const text = document.createElement('span');
    text.className = 'step__text';
    const name = document.createElement('span');
    name.className = 'step__name';
    name.textContent = safeExerciseName(g.exerciseId);
    const meta = document.createElement('span');
    meta.className = 'step__meta';
    const reps = t('home.repsEach', { reps: g.reps });
    meta.textContent = `${g.sets > 1 ? `${g.sets} × ${reps}` : reps} · ${t(`position.${exercisePosition(g.exerciseId)}`)}`;
    text.append(name, meta);
    li.append(illus, text);
    els.homeProgram.append(li);
  }
}

/** Today's situation in one sentence, and the right state for the start button. */
function renderPlanStatus(run: ProgramItem[] | null): void {
  const me = account();
  els.btnHomeStart.disabled = !run || run.length === 0;
  els.homeTitle.textContent = t('home.ready');
  if (!me) {
    els.homePlanNote.hidden = true;
    return;
  }
  const next = me.nextDate ? formatDate(me.nextDate, { weekday: 'long', month: 'long' }) : null;
  let note: string;
  if (!me.program) {
    note = t('home.noProgram');
    els.homeTitle.textContent = t('home.waiting');
  } else if (me.doneToday) {
    note = next ? t('home.doneTodayNext', { date: next }) : t('home.doneToday');
    els.homeTitle.textContent = t('home.doneTitle');
  } else if (!me.scheduledToday) {
    note = next ? t('home.restDayNext', { date: next }) : t('home.restDay');
    els.homeTitle.textContent = t('home.restTitle');
  } else {
    note = me.program.notes || '';
  }
  els.homePlanNote.textContent = note;
  els.homePlanNote.hidden = note === '';
}

function renderFeedback(): void {
  const fb = account()?.feedback[0];
  els.homeFeedback.hidden = !fb;
  if (!fb) return;
  els.homeFeedbackTitle.textContent = t('feedback.from', { name: fb.review.staffName ?? t('feedback.yourPhysio') });
  els.homeFeedbackDate.textContent = t('feedback.about', { date: relativeDay(fb.localDate) });
  els.homeFeedbackStars.innerHTML = starsHtml(fb.review.rating);
  els.homeFeedbackText.innerHTML = fb.review.commentPatient
    ? escapeHtml(fb.review.commentPatient)
    : escapeHtml(t(`feedback.status.${fb.review.status}`));
  els.homeFeedback.dataset.status = fb.review.status;
}

/** "Last session · yesterday · 89%" — continuity is what makes it feel like a product. */
async function renderLastSession(): Promise<void> {
  let sessions: SessionRecord[] = [];
  try {
    sessions = await sessionStore.list();
  } catch {
    sessions = [];
  }
  lastSession = sessions[0] ?? null;
  if (!lastSession) {
    els.homeLast.hidden = true;
    return;
  }
  const now = Date.now();
  const week = sessions.filter((s) => now - new Date(s.startedAt).getTime() < 7 * 86_400_000).length;
  const q = lastSession.totals.quality;
  els.homeLastTitle.textContent = t('home.lastSession', { when: relativeDay(lastSession.startedAt) });
  els.homeLastMeta.textContent = `${t('history.reps', { n: lastSession.totals.reps })} · ${t(
    week === 1 ? 'home.weekOne' : 'home.weekMany',
    { n: week },
  )}`;
  els.homeLastQuality.textContent = q === null ? '—' : `${q}%`;
  els.homeLastQuality.className = `home-last__q ${q === null ? '' : qualityClass(q)}`;
  els.homeLast.hidden = false;
}
