import { getExercise } from '@kine/exercise-library';
import type { SessionRecord } from '@kine/shared';
import { els } from '../app/dom';
import { isSeatedFront } from '../app/exercise';
import { relativeDay, safeExerciseName } from '../app/format';
import { showScreen } from '../app/router';
import { exerciseIllustration } from '../illustrations';
import { t } from '../i18n';
import { exercisePosition, loadProfile, programForArea, type PatientProfile } from '../profile';
import { REST_SECONDS } from '../session/controller';
import { sessionStore } from '../store/db';
import { qualityClass, showSummary } from './summary';

let lastSession: SessionRecord | null = null;

export function configureHome(): void {
  els.homeLast.addEventListener('click', () => {
    if (lastSession) showSummary(lastSession, { fresh: false });
  });
}

export function goHome(profile?: PatientProfile): void {
  const p = profile ?? loadProfile();
  if (!p) {
    showScreen('profile');
    return;
  }
  renderHome(p);
  showScreen('home');
}

export function renderHome(profile: PatientProfile): void {
  els.homeGreeting.textContent = t('home.greeting', { name: profile.name });

  const items = programForArea(profile.area);
  els.exerciseSelect.value = items[0]!.exerciseId;

  els.homeProgram.innerHTML = '';
  for (const item of items) {
    const li = document.createElement('li');
    li.className = 'step';
    const illus = document.createElement('span');
    illus.className = 'illus';
    illus.innerHTML = exerciseIllustration(item.exerciseId);
    const text = document.createElement('span');
    text.className = 'step__text';
    const name = document.createElement('span');
    name.className = 'step__name';
    name.textContent = safeExerciseName(item.exerciseId);
    const meta = document.createElement('span');
    meta.className = 'step__meta';
    meta.textContent = `${t('home.repsEach', { reps: item.targetReps })} · ${t(`position.${exercisePosition(item.exerciseId)}`)}`;
    text.append(name, meta);
    li.append(illus, text);
    els.homeProgram.append(li);
  }

  const allSeatedFront = items.every((i) => isSeatedFront(getExercise(i.exerciseId)));
  els.homeTip.textContent = t(allSeatedFront ? 'home.setupHintSeated' : 'home.setupHint');

  // ~5 s per rep plus the rest between exercises.
  const seconds = items.reduce((sum, i) => sum + i.targetReps * 5, 0) + (items.length - 1) * REST_SECONDS;
  const minutes = Math.max(1, Math.round(seconds / 60));
  els.homeSessionInfo.textContent = t('home.sessionInfo', { count: items.length, minutes });

  void renderLastSession();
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
