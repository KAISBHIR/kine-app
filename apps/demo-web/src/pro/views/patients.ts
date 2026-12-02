import type { PatientListItemDto } from '../../api/types';
import { get } from '../../api/client';
import { localDateOf } from '../../api/schedule';
import { relativeDay } from '../../app/format';
import { pt } from '../strings';
import { avatar, esc, failure, icon, loading, qualityChip, render, statusChip, navId, stale } from '../ui';

type Filter = 'all' | 'review' | 'missed';
let filter: Filter = 'all';
let query = '';

export async function showPatients(): Promise<void> {
  const nav = navId();
  loading();
  let list: PatientListItemDto[];
  try {
    list = await get<PatientListItemDto[]>(`/pro/patients?today=${localDateOf()}`);
  } catch (e) {
    if (!stale(nav)) failure(e);
    return;
  }
  if (stale(nav)) return;

  const el = render(`
    <header class="pro-head">
      <h1>${esc(pt('patients.title'))}</h1>
      <a class="btn btn--primary" href="#/new">${icon('plus')}${esc(pt('nav.new'))}</a>
    </header>
    <div class="ptools">
      <input id="psearch" class="input" type="search" placeholder="${esc(pt('patients.search'))}" value="${esc(query)}" />
      <div class="seg" role="group">
        ${(['all', 'review', 'missed'] as const)
          .map(
            (f) =>
              `<button class="seg__btn" data-filter="${f}" aria-pressed="${filter === f}">${esc(
                pt(f === 'all' ? 'patients.filterAll' : f === 'review' ? 'patients.filterReview' : 'patients.filterMissed'),
              )}</button>`,
          )
          .join('')}
      </div>
    </div>
    <div id="plist"></div>`);

  const draw = () => {
    const q = query.trim().toLowerCase();
    const rows = list.filter((p) => {
      if (q && !`${p.firstName} ${p.lastName}`.toLowerCase().includes(q)) return false;
      if (filter === 'review') return p.toReview > 0;
      if (filter === 'missed') return p.todayStatus === 'missed';
      return true;
    });
    const box = el.querySelector('#plist')!;
    if (list.length === 0) {
      box.innerHTML = `<div class="pro-empty"><p>${esc(pt('patients.empty'))}</p><a class="btn btn--primary" href="#/new">${icon('plus')}${esc(pt('today.firstRunCta'))}</a></div>`;
      return;
    }
    if (rows.length === 0) {
      box.innerHTML = `<p class="pro-muted">${esc(pt('patients.noMatch'))}</p>`;
      return;
    }
    box.innerHTML = `<ul class="ptable">${rows.map(row).join('')}</ul>`;
  };

  el.querySelector<HTMLInputElement>('#psearch')!.addEventListener('input', (e) => {
    query = (e.target as HTMLInputElement).value;
    draw();
  });
  for (const b of el.querySelectorAll<HTMLButtonElement>('[data-filter]')) {
    b.addEventListener('click', () => {
      filter = b.dataset.filter as Filter;
      for (const o of el.querySelectorAll('[data-filter]')) o.setAttribute('aria-pressed', String(o === b));
      draw();
    });
  }
  draw();
}

function row(p: PatientListItemDto): string {
  const adherence =
    p.adherence14 === null
      ? '<span class="pro-muted">—</span>'
      : `<span class="meter" title="${Math.round(p.adherence14 * 100)}%"><span style="--p:${p.adherence14}"></span></span><b>${Math.round(p.adherence14 * 100)}%</b>`;
  const today = !p.hasProgram
    ? `<span class="dchip dchip--none">${esc(pt('patients.noProgram'))}</span>`
    : p.status === 'paused'
      ? `<span class="dchip dchip--none">${esc(pt('patients.paused'))}</span>`
      : statusChip(p.todayStatus);
  return `<li><a class="prow" href="#/patients/${esc(p.id)}">
    ${avatar(p.firstName, p.lastName)}
    <span class="prow__name">${esc(`${p.firstName} ${p.lastName}`.trim())}
      ${p.toReview ? `<span class="prow__badge">${esc(pt('patients.toReview', { n: p.toReview }))}</span>` : ''}
      ${!p.consent ? `<span class="prow__badge prow__badge--muted">${esc(pt('consent.pending'))}</span>` : ''}</span>
    <span class="prow__cell prow__today"><small>${esc(pt('patients.today'))}</small>${today}</span>
    <span class="prow__cell prow__adh"><small>${esc(pt('patients.adherence'))}</small><span class="prow__meter">${adherence}</span></span>
    <span class="prow__cell prow__last"><small>${esc(pt('patients.last'))}</small>
      <span>${p.lastSessionAt ? `${esc(relativeDay(p.lastSessionAt))} ${qualityChip(p.lastQuality)}` : `<span class="pro-muted">${esc(pt('patients.never'))}</span>`}</span></span>
    ${icon('chev')}
  </a></li>`;
}
