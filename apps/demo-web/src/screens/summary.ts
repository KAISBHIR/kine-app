import { say, type ExerciseRecord, type SessionRecord } from '@kine/shared';
import { els } from '../app/dom';
import { chartsRange } from '../app/exercise';
import {
  cueLabel,
  escapeHtml,
  formatDate,
  formatDuration,
  formatTime,
  safeExercise,
  safeExerciseName,
} from '../app/format';
import { onScreenChange, showScreen, stage } from '../app/router';
import { exerciseIllustration } from '../illustrations';
import { getLocale, t } from '../i18n';
import { ARM_INDICES, SkeletonReplay, fitFramesToBody } from '../replay';
import { clipExtension, renderReplayClip } from '../share/replayClip';
import { fileStem, shareFiles, shareText, summaryText } from '../share/share';
import { renderSummaryImage } from '../share/summaryImage';
import { sessionStore } from '../store/db';
import { inflateTrack, repMarkers } from '../store/record';
import { videoFileExtension } from '../videoRecorder';
import { voice } from '../voice';

type SaveState = 'saving' | 'saved' | 'failed' | 'stored';

interface View {
  record: SessionRecord;
  /** Opened from History (an older session) rather than just finished. */
  review: boolean;
  replay: SkeletonReplay | null;
  image: Blob | null;
  clip: Blob | null;
  clipProgress: number;
  /** False when this browser cannot record a clip at all. */
  clipPossible: boolean;
  cameraVideo: Blob | null;
  urls: string[];
  abort: AbortController;
}

let view: View | null = null;
let backTo: () => void = () => undefined;

export function configureSummary(opts: { onBack: () => void; onNewSession: () => void }): void {
  backTo = opts.onBack;
  els.btnAgain.addEventListener('click', opts.onNewSession);
  els.doneBack.addEventListener('click', () => backTo());
  els.btnShare.addEventListener('click', openShareSheet);
  els.btnShareClose.addEventListener('click', closeShareSheet);
  els.shareSheet.addEventListener('click', (e) => {
    if (e.target === els.shareSheet) closeShareSheet();
  });
  els.btnShareImage.addEventListener('click', () => void shareImage(false));
  els.btnShareClip.addEventListener('click', () => void shareImage(true));
  els.btnShareCamera.addEventListener('click', () => void shareCamera());
  els.btnShareText.addEventListener('click', () => void shareAsText());
  els.btnReplayToggle.addEventListener('click', () => view?.replay?.toggle());
  els.btnReplaySpeed.addEventListener('click', toggleSpeed);
  els.replayScrub.addEventListener('input', () => {
    view?.replay?.pause();
    view?.replay?.seek(Number(els.replayScrub.value) / 1000);
  });
  els.btnDelete.addEventListener('click', () => void deleteCurrent());

  onScreenChange((next) => {
    if (next !== 'done') teardown();
  });
}

/**
 * Shows a session. `fresh` = it just ended: save it (with the consented
 * video once that arrives). Otherwise it is being reviewed from History.
 */
export function showSummary(
  record: SessionRecord,
  opts: { fresh: true; video: Promise<Blob | null> } | { fresh: false },
): void {
  teardown();
  view = {
    record,
    review: !opts.fresh,
    replay: null,
    image: null,
    clip: null,
    clipProgress: 0,
    clipPossible: true,
    cameraVideo: null,
    urls: [],
    abort: new AbortController(),
  };
  showScreen('done');
  render();
  setupReplay();

  if (opts.fresh && record.totals.reps === 0) {
    // Stopped before any repetition (wrong framing, changed their mind):
    // nothing worth keeping, and an empty entry would clutter History.
    els.doneSaved.hidden = true;
    void opts.video.then(() => undefined);
  } else if (opts.fresh) {
    els.doneSaved.hidden = false;
    setSaveState('saving');
    voice().say(say('cue.session_complete', getLocale()), 'cue');
    void opts.video.then(async (blob) => {
      if (!view || view.record !== record) return;
      if (blob) {
        record.video = { consent: true, mimeType: blob.type, sizeBytes: blob.size };
        showCameraVideo(blob);
      }
      try {
        await sessionStore.save(record, blob);
        if (view?.record === record) setSaveState('saved');
      } catch {
        if (view?.record === record) setSaveState('failed');
      }
    });
  } else {
    els.doneSaved.hidden = false;
    setSaveState('stored');
    if (record.video) {
      void sessionStore.getVideo(record.id).then((blob) => {
        if (blob && view?.record === record) showCameraVideo(blob);
      });
    }
  }

  prepareShareFiles();
}

/** Re-renders in the current language (the language switch is on every screen). */
export function rerenderSummary(): void {
  if (!view || stage() !== 'done') return;
  render();
  // The image and the clip carry text: rebuild them in the new language.
  view.abort.abort();
  view.abort = new AbortController();
  view.image = null;
  view.clip = null;
  view.clipProgress = 0;
  prepareShareFiles();
}

function teardown(): void {
  if (!view) return;
  view.abort.abort();
  view.replay?.destroy();
  for (const u of view.urls) URL.revokeObjectURL(u);
  els.videoPlayback.removeAttribute('src');
  els.videoPlayback.load();
  els.videoCard.hidden = true;
  closeShareSheet();
  view = null;
}

// --- rendering -------------------------------------------------------------

function render(): void {
  const { record, review } = view!;
  const tt = record.totals;

  els.doneBack.hidden = !review;
  els.btnDelete.hidden = !review;
  els.doneTitle.textContent = t(tt.reps > 0 ? 'done.title' : 'done.titleNone');
  els.doneDate.textContent = `${formatDate(record.startedAt)} · ${formatTime(record.startedAt)}`;
  els.sumReps.textContent = String(tt.reps);
  els.sumQuality.textContent = tt.quality === null ? '—' : `${tt.quality}%`;
  els.sumDuration.textContent = formatDuration(tt.durationMs);
  els.sumExdone.textContent = `${tt.exercisesDone}/${tt.exercisesPlanned}`;
  // Restart the ring fill animation from zero on every render.
  els.qringProgress.style.setProperty('--q', '0');
  requestAnimationFrame(() =>
    requestAnimationFrame(() => els.qringProgress.style.setProperty('--q', String((tt.quality ?? 0) / 100))),
  );

  els.sumExercises.innerHTML = '';
  for (const ex of record.exercises) els.sumExercises.append(exerciseCard(ex));
  renderCorrections(record);
}

function setSaveState(state: SaveState): void {
  els.doneSaved.dataset.state = state;
  const v = view;
  els.doneSavedText.textContent =
    state === 'saving'
      ? t('done.saving')
      : state === 'saved'
        ? t('done.saved')
        : state === 'failed'
          ? t('done.saveFailed')
          : t('done.stored', { date: v ? formatDate(v.record.startedAt, { weekday: undefined }) : '' });
}

function exerciseCard(ex: ExerciseRecord): HTMLLIElement {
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
function repChart(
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

function renderCorrections(record: SessionRecord): void {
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

  if (record.totals.reps === 0 && counts.size === 0) {
    els.sumCues.hidden = true;
    return;
  }
  els.sumCues.hidden = false;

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

  els.sumCues.innerHTML =
    `<h2 class="card__title">${escapeHtml(t('done.cuesTitle'))}</h2><ul class="corr-list">${rows}</ul>` +
    (counts.size ? `<p class="fineprint">${escapeHtml(t('done.correctionsHint'))}</p>` : '');
}

// --- replay ------------------------------------------------------------------

function setupReplay(): void {
  const v = view!;
  const track = v.record.skeleton;
  if (!track || track.frames.length < 2) {
    els.replayCard.hidden = true;
    return;
  }
  els.replayCard.hidden = false;

  const canvas = els.replayCanvas;
  // Portrait box: a seated person with arms raised is taller than wide.
  canvas.width = 720;
  canvas.height = 820;
  const frames = fitFramesToBody(inflateTrack(track), track.aspect, canvas.width / canvas.height);

  v.replay = new SkeletonReplay(canvas.getContext('2d')!, frames, {
    highlight: ARM_INDICES,
    onProgress: (ms, total) => {
      els.replayScrub.value = String(total ? Math.round((ms / total) * 1000) : 0);
      els.replayScrub.style.setProperty('--p', String(total ? ms / total : 0));
      els.replayTime.textContent = `${formatDuration(ms)} / ${formatDuration(total)}`;
    },
    onStateChange: (playing) => {
      els.btnReplayToggle.dataset.playing = String(playing);
      els.btnReplayToggle.setAttribute('aria-label', t(playing ? 'replay.pause' : 'replay.play'));
    },
  });
  v.replay.speed = 1;
  els.btnReplaySpeed.textContent = '1×';

  // One tick per counted rep, so a physio can jump straight to any of them.
  const total = v.replay.durationMs;
  els.replayMarks.innerHTML = '';
  if (total > 0) {
    for (const ms of repMarkers(v.record)) {
      const tick = document.createElement('span');
      tick.className = 'replay-marks__tick';
      tick.style.insetInlineStart = `${(ms / total) * 100}%`;
      els.replayMarks.append(tick);
    }
  }
  v.replay.play();
}

function toggleSpeed(): void {
  const r = view?.replay;
  if (!r) return;
  r.speed = r.speed === 1 ? 0.5 : 1;
  els.btnReplaySpeed.textContent = r.speed === 1 ? '1×' : '0.5×';
}

// --- consented camera video -------------------------------------------------

function showCameraVideo(blob: Blob): void {
  const v = view!;
  v.cameraVideo = blob;
  const url = URL.createObjectURL(blob);
  v.urls.push(url);
  els.videoPlayback.src = url;
  els.videoCard.hidden = false;
  refreshShareSheet();
}

// --- sharing -----------------------------------------------------------------

/**
 * Builds the shareable image and clip ahead of time. The share tap itself
 * must not await anything slow (iOS drops the share sheet otherwise).
 */
function prepareShareFiles(): void {
  const v = view!;
  const { record } = v;
  const signal = v.abort.signal;

  void renderSummaryImage(record)
    .then((blob) => {
      if (!signal.aborted && view === v) {
        v.image = blob;
        refreshShareSheet();
      }
    })
    .catch(() => undefined);

  v.clipPossible = record.skeleton !== null && record.totals.reps > 0;
  refreshShareSheet();
  if (!v.clipPossible) return;
  void renderReplayClip(
    record,
    (p) => {
      if (view === v && !signal.aborted) {
        v.clipProgress = p;
        refreshShareSheet();
      }
    },
    signal,
  )
    .then((blob) => {
      if (signal.aborted || view !== v) return;
      v.clip = blob;
      if (!blob) v.clipPossible = false;
      refreshShareSheet();
    })
    .catch(() => {
      if (view === v) {
        v.clipPossible = false;
        refreshShareSheet();
      }
    });
}

function refreshShareSheet(): void {
  const v = view;
  if (!v) return;
  els.btnShareImage.disabled = !v.image;
  els.btnShareClip.disabled = !(v.image && v.clip);
  els.btnShareClip.hidden = !v.clipPossible && !v.clip;
  els.btnShareClipMeta.textContent = v.clip
    ? t('share.clipMeta')
    : t('share.clipPreparing', { p: Math.round(v.clipProgress * 100) });
  els.btnShareCamera.hidden = !v.cameraVideo;
}

function openShareSheet(): void {
  refreshShareSheet();
  els.shareStatus.hidden = true;
  els.shareSheet.hidden = false;
  els.btnShareClose.focus();
}

function closeShareSheet(): void {
  els.shareSheet.hidden = true;
}

async function shareImage(withClip: boolean): Promise<void> {
  const v = view;
  if (!v?.image) return;
  const stem = fileStem(v.record);
  const files = [new File([v.image], `${stem}.png`, { type: 'image/png' })];
  if (withClip && v.clip) {
    files.push(new File([v.clip], `${stem}-squelette.${clipExtension(v.clip.type)}`, { type: v.clip.type }));
  }
  const outcome = await shareFiles(files, t('done.shareHeading'), summaryText(v.record));
  afterShare(outcome);
}

async function shareCamera(): Promise<void> {
  const v = view;
  if (!v?.cameraVideo) return;
  const ext = videoFileExtension(v.cameraVideo.type);
  const file = new File([v.cameraVideo], `${fileStem(v.record)}-video.${ext}`, { type: v.cameraVideo.type });
  afterShare(await shareFiles([file], t('done.shareHeading'), summaryText(v.record)));
}

async function shareAsText(): Promise<void> {
  const v = view;
  if (!v) return;
  afterShare(await shareText(t('done.shareHeading'), summaryText(v.record)));
}

function afterShare(outcome: 'shared' | 'downloaded' | 'cancelled' | 'copied'): void {
  if (outcome === 'cancelled') return;
  if (outcome === 'shared') {
    closeShareSheet();
    toast(t('share.sent'));
    return;
  }
  els.shareStatus.hidden = false;
  els.shareStatus.textContent = t(outcome === 'copied' ? 'done.shareCopied' : 'share.downloaded');
}

export function toast(text: string): void {
  els.toast.textContent = text;
  els.toast.hidden = false;
  els.toast.classList.remove('is-in');
  void els.toast.offsetWidth;
  els.toast.classList.add('is-in');
  window.setTimeout(() => (els.toast.hidden = true), 3200);
}

async function deleteCurrent(): Promise<void> {
  const v = view;
  if (!v) return;
  if (!confirm(t('done.deleteConfirm'))) return;
  try {
    await sessionStore.remove(v.record.id);
    toast(t('done.deleted'));
  } catch {
    // Nothing to undo: the session simply stays in the list.
  }
  backTo();
}
