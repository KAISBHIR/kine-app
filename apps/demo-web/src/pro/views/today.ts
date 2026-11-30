import type { OverviewDto } from '../../api/types';
import { get } from '../../api/client';
import { localDateOf } from '../../api/schedule';
import { formatDate, formatDuration, formatTime, relativeDay } from '../../app/format';
import { go, setReviewBadge, staff } from '../main';
import { pt } from '../strings';
import { avatar, esc, failure, icon, loading, qualityChip, render, statusChip, navId, stale } from '../ui';

/** The review queue, kept so the review screen can offer "save and next". */
let queue: string[] = [];

export function reviewQueue(): string[] {
  return queue;
}

export function setReviewQueue(ids: string[]): void {
  queue = ids;
  setReviewBadge(ids.length);
}

export async function showToday(): Promise<void> {
  const nav = navId();
  loading();
  let o: OverviewDto;
  try {
    o = await get<OverviewDto>(`/pro/overview?today=${localDateOf()}`);
  } catch (e) {
    if (!stale(nav)) failure(e);
    return;
  }
  if (stale(nav)) return;
  setReviewQueue(o.toReview.map((s) => s.id));
  const k = o.kpis;
  // The whole name: a first word is often a title ("Dr Sarah Haddad").
  const firstName = staff().staff.name;
  const date = formatDate(o.today);

  const kpi = (value: string, label: string, sub = '', accent = '') =>
    `<div class="kpi ${accent}"><b>${value}</b><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;

  const reviewList = o.toReview.length
    ? `<ul class="rlist">${o.toReview
        .map((s) => {
          const [first = '', ...rest] = s.patientName.split(' ');
          return `<li><a class="ritem" href="#/sessions/${esc(s.id)}">
            ${avatar(first, rest.join(' '))}
            <span class="ritem__body">
              <span class="ritem__name">${esc(s.patientName)}</span>
              <span class="ritem__meta">${esc(relativeDay(s.localDate))} · ${esc(formatTime(s.startedAt))} · ${s.totals.reps} ${esc(pt('common.reps'))} · ${formatDuration(s.totals.durationMs)}${s.hasVideo ? ` · ${icon('video')}` : ''}</span>
            </span>
            ${qualityChip(s.totals.quality)}
            <span class="ritem__go">${esc(pt('review.open'))}${icon('chev')}</span>
          </a></li>`;
        })
        .join('')}</ul>`
    : `<div class="pro-empty pro-empty--ok">${icon('check')}<p>${esc(pt('today.reviewEmpty'))}</p></div>`;

  const planList = o.todayPlan.length
    ? `<ul class="plist">${o.todayPlan
        .map((p) => {
          const [first = '', ...rest] = p.patientName.split(' ');
          const href = p.sessionId ? `#/sessions/${p.sessionId}` : `#/patients/${p.patientId}`;
          return `<li><a class="pitem" href="${esc(href)}">${avatar(first, rest.join(' '))}<span class="pitem__name">${esc(p.patientName)}</span>${statusChip(p.status)}</a></li>`;
        })
        .join('')}</ul>`
    : `<p class="pro-muted">${esc(pt('today.planEmpty'))}</p>`;

  const firstRun =
    k.activePatients === 0
      ? `<div class="firstrun card">
           <p>${esc(pt('today.firstRun'))}</p>
           <a class="btn btn--primary" href="#/new">${icon('plus')}${esc(pt('today.firstRunCta'))}</a>
         </div>`
      : '';

  const el = render(`
    <header class="pro-head">
      <div>
        <p class="pro-head__date">${esc(date.charAt(0).toUpperCase() + date.slice(1))}</p>
        <h1>${esc(pt('today.hello', { name: firstName }))}</h1>
      </div>
      ${o.toReview.length ? `<button id="start-review" class="btn btn--primary">${esc(pt('today.startReview', { n: o.toReview.length }))}${icon('chev')}</button>` : ''}
    </header>
    ${firstRun}
    <section class="kpis">
      ${kpi(String(k.activePatients), pt('today.kpiPatients'))}
      ${kpi(`${k.doneToday}/${k.scheduledToday}`, pt('today.kpiToday'), '', k.scheduledToday && k.doneToday === k.scheduledToday ? 'kpi--ok' : '')}
      ${kpi(String(k.toReview), pt('today.kpiReview'), '', k.toReview ? 'kpi--attention' : 'kpi--ok')}
      ${kpi(k.adherence7 === null ? '—' : `${Math.round(k.adherence7 * 100)}%`, pt('today.kpiAdherence'))}
    </section>
    <div class="pro-cols">
      <section class="card pro-panel">
        <h2 class="card__title">${esc(pt('today.reviewTitle'))}</h2>
        ${reviewList}
      </section>
      <section class="card pro-panel">
        <h2 class="card__title">${esc(pt('today.planTitle'))}</h2>
        ${planList}
      </section>
    </div>`);

  el.querySelector('#start-review')?.addEventListener('click', () => go(`#/sessions/${queue[0]}`));
}
