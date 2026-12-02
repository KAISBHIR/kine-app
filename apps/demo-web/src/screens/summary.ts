import { say, type SessionRecord } from '@kine/shared';
import type { ReviewDto } from '../api/types';
import { localDateOf } from '../api/schedule';
import { account } from '../patient/account';
import { enqueue, flushOutbox, onSendState } from '../patient/sync';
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
import { getLocale, t } from '../i18n';
import { correctionsHtml, exerciseCard, starsHtml } from '../ui/report';
import { ARM_INDICES, SkeletonReplay, fitFramesToBody } from '../replay';
import { clipExtension, renderReplayClip } from '../share/replayClip';
import { fileStem, shareFiles, shareText, summaryText } from '../share/share';
import { renderSummaryImage } from '../share/summaryImage';
import { sessionStore } from '../store/db';
import { inflateTrack, repMarkers } from '../store/record';
import { videoFileExtension } from '../videoRecorder';
import { voice } from '../voice';

type SaveState = 'saving' | 'saved' | 'failed' | 'stored' | 'sending' | 'sent' | 'queued' | 'sendFailed';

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
  opts: { fresh: true; video: Promise<Blob | null> } | { fresh: false; review?: ReviewDto | null },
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
        return;
      }
      // A patient of a centre: the session goes to the physio too.
      const me = account();
      if (me) {
        await enqueue(record.id, localDateOf(new Date(record.startedAt)), me.program?.id ?? null);
        if (view?.record === record) setSaveState('sending');
        void flushOutbox();
      }
    });
  } else {
    els.doneSaved.hidden = false;
    setSaveState('stored');
    showFeedback(opts.review ?? null);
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
  els.doneFeedback.hidden = true;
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
  const corr = correctionsHtml(record);
  els.sumCues.hidden = corr === null;
  els.sumCues.innerHTML = corr ?? '';
}

function setSaveState(state: SaveState, progress?: number): void {
  els.doneSaved.dataset.state = state;
  const v = view;
  const center = account()?.center.name ?? '';
  const text: Record<SaveState, string> = {
    saving: t('done.saving'),
    saved: t('done.saved'),
    failed: t('done.saveFailed'),
    stored: t('done.stored', { date: v ? formatDate(v.record.startedAt, { weekday: undefined }) : '' }),
    sending:
      progress !== undefined && progress < 1
        ? t('done.sendingVideo', { p: Math.round(progress * 100) })
        : t('done.sending', { center }),
    sent: t('done.sent', { center }),
    queued: t('done.queued'),
    sendFailed: t('done.sendFailed'),
  };
  els.doneSavedText.textContent = text[state];
}

/** The badge follows the outbox: sending → sent (or queued until back online). */
onSendState((id, state, progress) => {
  if (view?.record.id !== id || stage() !== 'done' || view.review) return;
  setSaveState(state === 'failed' ? 'sendFailed' : state, progress);
});

/** The physio's rating and message, when this session has been reviewed. */
function showFeedback(review: ReviewDto | null): void {
  els.doneFeedback.hidden = !review;
  if (!review) return;
  els.doneFeedbackTitle.textContent = t('feedback.from', { name: review.staffName ?? t('feedback.yourPhysio') });
  els.doneFeedbackDate.textContent = formatDate(review.updatedAt, { weekday: undefined });
  els.doneFeedbackStars.innerHTML = starsHtml(review.rating);
  els.doneFeedbackText.textContent = review.commentPatient || t(`feedback.status.${review.status}`);
  els.doneFeedback.dataset.status = review.status;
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
  els.btnReplaySpeed.title = t('replay.speed');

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
