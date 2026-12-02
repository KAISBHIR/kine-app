import type { ExerciseRecord, SessionRecord } from '@kine/shared';
import { chartsRange } from '../app/exercise';
import { cueLabel, escapeHtml, safeExercise, safeExerciseName } from '../app/format';
import { exerciseIllustration } from '../illustrations';
import { t } from '../i18n';

/**
 * The session report — one card per exercise with every repetition charted,
 * and the corrections given. Pure DOM builders fed by a SessionRecord, shared
 * by the patient's summary and the physio's review screen, so both always
 * show the same numbers the same way.
 */

export function exerciseCard(ex: ExerciseRecord): HTMLLIElement {
  const def = safeExercise(ex.exerciseId);
  const s = ex.summary;
  const li = document.createElement('li');
  li.className = 'exr';

  const head = document.createElement('div');
  head.className = 'exr__head';
  const illus = document.createElement('span');
  illus.className = 'illus';
  illus.innerHTML = exerciseIllustration(ex.exerciseId);
  const text = document.createElement('div');
  text.className = 'exr__text';
  const name = document.createElement('p');
  name.className = 'exr__name';
  name.textContent = safeExerciseName(ex.exerciseId);
  const meta = document.createElement('p');
  meta.className = 'exr__meta';
  text.append(name, meta);
  head.append(illus, text);
  li.append(head);

  if (!s || s.reps === 0) {
    meta.textContent = t('done.notDone');
    li.classList.add('exr--muted');
    return li;
  }

  meta.textContent = `${s.reps}/${ex.targetReps} ${t('done.repsShort')}`;
  if (s.quality !== null) {
    const q = document.createElement('span');
    q.className = `exr__q ${qualityClass(s.quality)}`;
    q.textContent = `${s.quality}%`;
    head.append(q);
  }

  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuenow', String(s.reps));
  bar.setAttribute('aria-valuemax', String(ex.targetReps));
  bar.setAttribute('aria-label', `${safeExerciseName(ex.exerciseId)} — ${s.reps}/${ex.targetReps} ${t('done.repsShort')}`);
  const fill = document.createElement('span');
  fill.style.setProperty('--p', String(Math.min(1, s.reps / ex.targetReps)));
  bar.append(fill);
  li.append(bar);

  const tags: string[] = [];
  if (def && chartsRange(def) && s.bestPeakDeg !== null) tags.push(`~${Math.round(s.bestPeakDeg)}°`);
  if (def?.side === 'either') {
    tags.push(`${t('done.leftArm')} · ${s.perSide.left?.reps ?? 0}`);
    tags.push(`${t('done.rightArm')} · ${s.perSide.right?.reps ?? 0}`);
  }
  if (tags.length) {
    const row = document.createElement('div');
    row.className = 'exr__tags';
    for (const label of tags) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = label;
      row.append(tag);
    }
    li.append(row);
  }

  if (s.repLog.length > 0 && def) li.append(repChart(def, s));
  return li;
}

export function qualityClass(q: number): string {
  return q >= 75 ? 'is-good' : q >= 50 ? 'is-mid' : 'is-low';
}

/**
 * One bar per counted rep. Range of motion against the goal line where the
 * camera angle is meaningful; rep quality otherwise (front-view elbow bends).
 */
export function repChart(
  def: NonNullable<ReturnType<typeof safeExercise>>,
  s: NonNullable<ExerciseRecord['summary']>,
): HTMLElement {
  const fig = document.createElement('figure');
  fig.className = 'repchart';
  const byAngle = chartsRange(def);
  const values = s.repLog.map((r) => (byAngle ? r.peakDeg : r.quality));
  // Quality charts: 80% is a well-executed rep; the axis still runs to 100.
  const goal = byAngle ? def.rom.goalPeakDeg : 80;
  const okFrom = byAngle ? def.rom.minAcceptablePeakDeg : 60;
  const top = byAngle ? Math.max(goal * 1.12, ...values) : 100;

  const W = 300;
  const H = 86;
  const gap = 4;
  const n = values.length;
  const bw = Math.min(26, (W - gap * (n - 1)) / n);
  const x0 = (W - (n * bw + (n - 1) * gap)) / 2;
  const goalY = H - (goal / top) * H;

  const bars = values
    .map((v, i) => {
      const h = Math.max(4, (v / top) * H);
      const cls = v >= goal ? 'is-good' : v >= okFrom ? 'is-mid' : 'is-low';
      return `<rect class="${cls}" x="${(x0 + i * (bw + gap)).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(6, bw / 2).toFixed(1)}" style="--i:${i}"><title>${Math.round(v)}${byAngle ? '°' : '%'}</title></rect>`;
    })
    .join('');

  fig.innerHTML =
    `<svg viewBox="0 0 ${W} ${H + 2}" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(t(byAngle ? 'done.romChart' : 'done.qualityChart'))}">` +
    `<line class="repchart__goal" x1="0" x2="${W}" y1="${goalY.toFixed(1)}" y2="${goalY.toFixed(1)}" />${bars}</svg>` +
    `<figcaption><span>${escapeHtml(t(byAngle ? 'done.romChart' : 'done.qualityChart'))}</span>` +
    `<span class="repchart__legend">— ${escapeHtml(t('done.goal'))} ${goal}${byAngle ? '°' : '%'}</span></figcaption>`;
  return fig;
}

/** The corrections card body; null when there is nothing to show. */
export function correctionsHtml(record: SessionRecord): string | null {
  const counts = new Map<string, number>();
  let tooFast = 0;
  for (const ex of record.exercises) {
    if (!ex.summary) continue;
    const def = safeExercise(ex.exerciseId);
    for (const [id, n] of Object.entries(ex.summary.cues)) {
      const label = cueLabel(def, id);
      counts.set(label, (counts.get(label) ?? 0) + n);
    }
    tooFast += ex.summary.rejectedReps;
  }
  if (tooFast > 0) counts.set(t('done.tooFast'), tooFast);
  if (record.totals.reps === 0 && counts.size === 0) return null;

  const rows = counts.size
    ? [...counts]
        .sort((a, b) => b[1] - a[1])
        .map(
          ([label, n]) =>
            `<li class="corr"><span class="corr__icon" aria-hidden="true">!</span>` +
            `<span class="corr__label">${escapeHtml(label)}</span><span class="corr__n">× ${n}</span></li>`,
        )
        .join('')
    : `<li class="corr corr--ok"><span class="corr__icon" aria-hidden="true">✓</span>` +
      `<span class="corr__label">${escapeHtml(t('done.noCues'))}</span></li>`;

  return (
    `<h2 class="card__title">${escapeHtml(t('done.cuesTitle'))}</h2><ul class="corr-list">${rows}</ul>` +
    (counts.size ? `<p class="fineprint">${escapeHtml(t('done.correctionsHint'))}</p>` : '')
  );
}

/** Five stars, filled up to `rating` — always with the number for screen readers. */
export function starsHtml(rating: number): string {
  let out = `<span class="stars" role="img" aria-label="${rating}/5">`;
  for (let i = 1; i <= 5; i++) out += `<span class="stars__s${i <= rating ? ' is-on' : ''}">★</span>`;
  return `${out}</span>`;
}
