import type { SessionRecord } from '@kine/shared';
import type { OverviewDto, ReviewBody, ReviewDto, ReviewStatus, SessionDetailDto } from '../../api/types';
import { get, put } from '../../api/client';
import { localDateOf } from '../../api/schedule';
import { formatDate, formatDuration, formatTime } from '../../app/format';
import { ARM_INDICES, SkeletonReplay, fitFramesToBody } from '../../replay';
import { inflateTrack, repMarkers } from '../../store/record';
import { correctionsHtml, exerciseCard } from '../../ui/report';
import { go } from '../main';
import { pt, type ProKey } from '../strings';
import { busy, errorMessage, esc, failure, icon, loading, render, toast, navId, stale } from '../ui';
import { reviewQueue, setReviewQueue } from './today';

let replay: SkeletonReplay | null = null;

export async function showSession(id: string): Promise<void> {
  replay?.destroy();
  replay = null;
  const nav = navId();
  loading();
  let s: SessionDetailDto;
  try {
    s = await get<SessionDetailDto>(`/pro/sessions/${encodeURIComponent(id)}`);
  } catch (e) {
    if (!stale(nav)) failure(e);
    return;
  }
  if (stale(nav)) return;
  // Opened from a link rather than the queue: load the queue for "save and next".
  if (reviewQueue().length === 0) {
    void get<OverviewDto>(`/pro/overview?today=${localDateOf()}`)
      .then((o) => setReviewQueue(o.toReview.map((x) => x.id)))
      .catch(() => undefined);
  }

  const record: SessionRecord = {
    id: s.id,
    schemaVersion: 1,
    startedAt: s.startedAt,
    endedAt: s.endedAt,
    locale: '',
    appVersion: s.appVersion,
    exercises: s.exercises,
    totals: s.totals,
    skeleton: s.skeleton,
    video: s.videoMeta,
  };
  const tt = s.totals;
  const date = formatDate(s.startedAt);
  const r = s.review;

  const el = render(`
    <a class="back-link" href="#/patients/${esc(s.patientId)}">← ${esc(s.patientName)}</a>
    <header class="pro-head pro-head--session">
      <div>
        <p class="pro-head__date">${esc(date.charAt(0).toUpperCase() + date.slice(1))} · ${esc(formatTime(s.startedAt))}</p>
        <h1>${esc(s.patientName)}</h1>
      </div>
      <div class="sstats">
        <div><b>${tt.quality === null ? '—' : `${tt.quality}%`}</b><span>${esc(pt('common.quality'))}</span></div>
        <div><b>${tt.reps}</b><span>${esc(pt('common.reps'))}</span></div>
        <div><b>${formatDuration(tt.durationMs)}</b><span>${esc(pt('common.duration'))}</span></div>
        <div><b>${tt.exercisesDone}/${tt.exercisesPlanned}</b><span>${esc(pt('common.exercises'))}</span></div>
      </div>
    </header>

    <div class="review-layout">
      <div class="review-main">
        <ul id="rep-cards" class="ex-results"></ul>
        <div id="rep-corr" class="card corrections"></div>
        ${
          s.skeleton && s.skeleton.frames.length > 1
            ? `<section class="card replay">
                <h2 class="card__title">${esc(pt('review.replay'))}</h2>
                <div class="replay__stage"><canvas id="pro-replay" class="replay__canvas" width="720" height="820"></canvas></div>
                <div class="replay__controls">
                  <button id="pr-play" class="replay__play" data-playing="true" aria-label="Pause">
                    <svg class="replay__icon-play" viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5Z"/></svg>
                    <svg class="replay__icon-pause" viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>
                  </button>
                  <div class="replay__track">
                    <input id="pr-scrub" class="replay__scrub" type="range" min="0" max="1000" value="0" aria-label="Position" />
                    <div id="pr-marks" class="replay-marks" aria-hidden="true"></div>
                  </div>
                  <button id="pr-speed" class="replay__speed">1×</button>
                </div>
                <p id="pr-time" class="replay__time">0:00</p>
              </section>`
            : ''
        }
        ${
          s.hasVideo
            ? `<section class="card">
                <h2 class="card__title">${icon('video')} ${esc(pt('review.video'))}</h2>
                <div id="video-box"><button id="video-load" class="btn btn--secondary">${esc(pt('review.videoLoad'))}</button></div>
              </section>`
            : ''
        }
      </div>

      <aside class="review-side">
        <form id="review" class="card form review-form">
          <h2 class="card__title">${esc(pt('review.title'))}</h2>
          ${r ? `<p class="pro-note">${esc(pt('review.reviewedBy', { name: r.staffName ?? '—', date: formatDate(r.updatedAt, { weekday: undefined }) }))}</p>` : ''}
          <fieldset class="field">
            <legend class="field__label">${esc(pt('review.rating'))}</legend>
            <div class="rate" role="radiogroup">
              ${[1, 2, 3, 4, 5]
                .map(
                  (n) =>
                    `<label class="rate__star"><input type="radio" name="rating" value="${n}" ${r?.rating === n ? 'checked' : ''} /><span aria-hidden="true">★</span><span class="sr">${n}/5</span></label>`,
                )
                .join('')}
            </div>
          </fieldset>
          <fieldset class="field">
            <legend class="field__label">${esc(pt('review.status'))}</legend>
            <div class="seg seg--status">
              ${(['good', 'watch', 'adjust'] as ReviewStatus[])
                .map(
                  (st) =>
                    `<label class="seg__opt seg__opt--${st}"><input type="radio" name="status" value="${st}" ${(r?.status ?? 'good') === st ? 'checked' : ''} /><span>${esc(pt(`review.${st}` as ProKey))}</span></label>`,
                )
                .join('')}
            </div>
          </fieldset>
          <label class="field"><span class="field__label">${esc(pt('review.message'))}</span>
            <textarea class="input textarea" name="commentPatient" rows="3" maxlength="1000" placeholder="${esc(pt('review.messagePh'))}">${esc(r?.commentPatient ?? '')}</textarea>
            <span class="quick">${(['review.quick1', 'review.quick2', 'review.quick3', 'review.quick4'] as const)
              .map((k) => `<button type="button" class="quick__chip" data-quick="${esc(pt(k))}">${esc(pt(k))}</button>`)
              .join('')}</span></label>
          <label class="field"><span class="field__label">${esc(pt('review.note'))}</span>
            <textarea class="input textarea" name="noteInternal" rows="2" maxlength="2000" placeholder="${esc(pt('review.notePh'))}">${esc(r?.noteInternal ?? '')}</textarea></label>
          <p id="review-error" class="error" role="alert" hidden></p>
          <div class="review-form__actions">
            <button class="btn btn--primary btn--block" type="submit" data-next="1">${esc(pt('review.saveNext'))}${icon('chev')}</button>
            <button class="btn btn--secondary btn--block" type="submit" data-next="0">${esc(pt('review.save'))}</button>
          </div>
          <a class="link review-form__adjust" href="#/patients/${esc(s.patientId)}/program">${esc(pt('review.adjustProgram'))}</a>
        </form>
      </aside>
    </div>`);

  const cards = el.querySelector('#rep-cards')!;
  for (const ex of record.exercises) cards.append(exerciseCard(ex));
  const corr = correctionsHtml(record);
  const corrEl = el.querySelector<HTMLElement>('#rep-corr')!;
  corrEl.hidden = corr === null;
  corrEl.innerHTML = corr ?? '';

  mountReplay(el, record);

  el.querySelector('#video-load')?.addEventListener('click', (e) => {
    void busy(e.currentTarget as HTMLButtonElement, async () => {
      try {
        const { url } = await get<{ url: string }>(`/pro/sessions/${encodeURIComponent(s.id)}/video`);
        el.querySelector('#video-box')!.innerHTML = `<video class="video-playback" src="${esc(url)}" controls playsinline></video>`;
      } catch (err) {
        toast(errorMessage(err));
      }
    });
  });

  const form = el.querySelector<HTMLFormElement>('#review')!;
  for (const chip of form.querySelectorAll<HTMLButtonElement>('[data-quick]')) {
    chip.addEventListener('click', () => {
      const ta = form.querySelector<HTMLTextAreaElement>('textarea[name="commentPatient"]')!;
      ta.value = ta.value.trim() ? `${ta.value.trim()} ${chip.dataset.quick}` : chip.dataset.quick!;
      ta.focus();
    });
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const submitter = (e as SubmitEvent).submitter as HTMLButtonElement | null;
    const next = submitter?.dataset.next === '1';
    const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const err = form.querySelector<HTMLElement>('#review-error')!;
    if (!v.rating) {
      err.textContent = pt('review.needRating');
      err.hidden = false;
      return;
    }
    err.hidden = true;
    const body: ReviewBody = {
      rating: Number(v.rating),
      status: (v.status as ReviewStatus) ?? 'good',
      commentPatient: v.commentPatient ?? '',
      noteInternal: v.noteInternal ?? '',
    };
    void busy(submitter, async () => {
      try {
        await put<ReviewDto>(`/pro/sessions/${encodeURIComponent(s.id)}/review`, body);
        const remaining = reviewQueue().filter((x) => x !== s.id);
        setReviewQueue(remaining);
        toast(pt('review.saved'));
        if (next) {
          if (remaining[0]) go(`#/sessions/${remaining[0]}`);
          else {
            toast(pt('review.allDone'));
            go('#/today');
          }
        } else {
          go(`#/sessions/${s.id}`);
        }
      } catch (ex) {
        err.textContent = errorMessage(ex);
        err.hidden = false;
      }
    });
  });
}

function mountReplay(el: HTMLElement, record: SessionRecord): void {
  const canvas = el.querySelector<HTMLCanvasElement>('#pro-replay');
  const track = record.skeleton;
  if (!canvas || !track) return;
  const frames = fitFramesToBody(inflateTrack(track), track.aspect, canvas.width / canvas.height);
  const scrub = el.querySelector<HTMLInputElement>('#pr-scrub')!;
  const time = el.querySelector<HTMLElement>('#pr-time')!;
  const play = el.querySelector<HTMLButtonElement>('#pr-play')!;
  replay = new SkeletonReplay(canvas.getContext('2d')!, frames, {
    highlight: ARM_INDICES,
    onProgress: (ms, total) => {
      scrub.value = String(total ? Math.round((ms / total) * 1000) : 0);
      scrub.style.setProperty('--p', String(total ? ms / total : 0));
      time.textContent = `${formatDuration(ms)} / ${formatDuration(total)}`;
    },
    onStateChange: (playing) => (play.dataset.playing = String(playing)),
  });
  const total = replay.durationMs;
  const marks = el.querySelector<HTMLElement>('#pr-marks')!;
  for (const ms of repMarkers(record)) {
    const tick = document.createElement('span');
    tick.className = 'replay-marks__tick';
    tick.style.insetInlineStart = `${(ms / total) * 100}%`;
    marks.append(tick);
  }
  play.addEventListener('click', () => replay?.toggle());
  scrub.addEventListener('input', () => {
    replay?.pause();
    replay?.seek(Number(scrub.value) / 1000);
  });
  const speed = el.querySelector<HTMLButtonElement>('#pr-speed')!;
  speed.addEventListener('click', () => {
    if (!replay) return;
    replay.speed = replay.speed === 1 ? 0.5 : 1;
    speed.textContent = replay.speed === 1 ? '1×' : '0.5×';
  });
  replay.play();
}

window.addEventListener('hashchange', () => {
  if (!location.hash.startsWith('#/sessions/')) {
    replay?.destroy();
    replay = null;
  }
});
