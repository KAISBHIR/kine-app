import type { PatientDetailDto } from '../../api/types';
import { del, get, patch } from '../../api/client';
import type { PatientExportDto } from '../../api/types';
import { dayOfWeek, localDateOf } from '../../api/schedule';
import { formatDate, formatTime, relativeDay } from '../../app/format';
import { go, staff } from '../app';
import { pt, type ProKey } from '../strings';
import { avatar, busy, errorMessage, esc, failure, icon, loading, qualityChip, render, statusChip, toast, navId, stale } from '../ui';
import { renderAccess } from './access';
import { AREAS, LANGS } from './newPatient';
import { renderProgramEditor } from './program';

export type PatientTab = 'follow' | 'program' | 'access' | 'info';

export async function showPatient(id: string, tab: PatientTab): Promise<void> {
  const nav = navId();
  loading();
  let d: PatientDetailDto;
  try {
    d = await get<PatientDetailDto>(`/pro/patients/${encodeURIComponent(id)}?today=${localDateOf()}`);
  } catch (e) {
    if (!stale(nav)) failure(e);
    return;
  }
  if (stale(nav)) return;
  const p = d.patient;
  const age = p.birthYear ? new Date().getFullYear() - p.birthYear : null;
  const tabs: Array<[PatientTab, ProKey]> = [
    ['follow', 'patient.tabFollow'],
    ['program', 'patient.tabProgram'],
    ['access', 'patient.tabAccess'],
    ['info', 'patient.tabInfo'],
  ];
  const hasAccess = d.access.link || d.access.code || d.access.email;

  const el = render(`
    <a class="back-link" href="#/patients">${esc(pt('patient.back'))}</a>
    <header class="phead">
      ${avatar(p.firstName, p.lastName)}
      <div class="phead__text">
        <h1>${esc(`${p.firstName} ${p.lastName}`.trim())}</h1>
        <p class="phead__meta">${[age ? pt('patient.age', { n: age }) : '', pt(`area.${p.area}` as ProKey), pt(`lang.${p.locale}` as ProKey)]
          .filter(Boolean)
          .map(esc)
          .join(' · ')}${p.status !== 'active' ? ` · <span class="dchip dchip--none">${esc(pt(p.status === 'paused' ? 'info.paused' : 'info.archived'))}</span>` : ''}</p>
        <p class="phead__consent ${p.consentAt ? 'is-ok' : ''}">${esc(
          p.consentAt ? pt('consent.given', { date: formatDate(p.consentAt, { weekday: undefined }) }) : pt('consent.pendingStep'),
        )}</p>
      </div>
    </header>
    ${
      !d.program || !hasAccess
        ? `<div class="setup-steps">
            ${!d.program ? `<a class="setup-step" href="#/patients/${esc(p.id)}/program"><span>1</span>${esc(pt('patient.noProgramYet'))}<b>${esc(pt('patient.setProgram'))}${icon('chev')}</b></a>` : ''}
            ${!hasAccess ? `<a class="setup-step" href="#/patients/${esc(p.id)}/access"><span>${d.program ? 1 : 2}</span>${esc(pt('patient.noAccessYet'))}<b>${esc(pt('patient.giveAccess'))}${icon('chev')}</b></a>` : ''}
          </div>`
        : ''
    }
    <nav class="tabs" role="tablist">
      ${tabs
        .map(
          ([t, key]) =>
            `<a class="tabs__tab" role="tab" href="#/patients/${esc(p.id)}${t === 'follow' ? '' : `/${t}`}" aria-selected="${t === tab}">${esc(pt(key))}</a>`,
        )
        .join('')}
    </nav>
    <section id="ptab" class="ptab"></section>`);

  const box = el.querySelector<HTMLElement>('#ptab')!;
  if (tab === 'program') renderProgramEditor(box, d);
  else if (tab === 'access') renderAccess(box, d);
  else if (tab === 'info') renderInfo(box, d);
  else renderFollow(box, d);
}

/** Follow-up: the 4-week calendar, the quality trend, every session. */
function renderFollow(box: HTMLElement, d: PatientDetailDto): void {
  const weeks: string[] = [];
  for (let w = 0; w < 4; w++) {
    const days = d.calendar.slice(w * 7, w * 7 + 7);
    weeks.push(
      days
        .map((c) => {
          const label = `${formatDate(c.date, { weekday: 'short', month: 'short' })} — ${pt(`status.${c.status}` as ProKey)}`;
          const inner = `<span class="cal__d">${Number(c.date.slice(8))}</span>${c.quality !== null ? `<span class="cal__q">${c.quality}</span>` : ''}`;
          return c.sessionId
            ? `<a class="cal__day cal__day--${c.status}" href="#/sessions/${esc(c.sessionId)}" title="${esc(label)}">${inner}<span class="sr">${esc(label)}</span></a>`
            : `<span class="cal__day cal__day--${c.status}" title="${esc(label)}">${inner}<span class="sr">${esc(label)}</span></span>`;
        })
        .join(''),
    );
  }
  const legend = (['done', 'missed', 'planned', 'extra'] as const)
    .map((s) => `<span class="cal__leg"><i class="cal__dot cal__day--${s}"></i>${esc(pt(`status.${s}`))}</span>`)
    .join('');

  const rated = d.sessions.filter((s) => s.totals.quality !== null).slice(0, 14).reverse();
  let trend = `<p class="pro-muted">${esc(pt('patient.trendHint'))}</p>`;
  if (rated.length >= 2) {
    const W = 320;
    const H = 100;
    const qs = rated.map((s) => s.totals.quality!);
    const lo = Math.max(0, Math.min(...qs) - 10);
    const hi = Math.min(100, Math.max(...qs) + 10);
    const x = (i: number) => 10 + (i * (W - 20)) / (qs.length - 1);
    const y = (q: number) => H - 10 - ((q - lo) / Math.max(1, hi - lo)) * (H - 20);
    const pts = qs.map((q, i) => `${x(i).toFixed(1)},${y(q).toFixed(1)}`).join(' ');
    trend = `<svg class="trend__chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(pt('patient.trend'))}">
      <polygon class="trend__area" points="${x(0).toFixed(1)},${H} ${pts} ${x(qs.length - 1).toFixed(1)},${H}"/>
      <polyline class="trend__line" points="${pts}"/>
      ${qs.map((q, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(q).toFixed(1)}" r="${i === qs.length - 1 ? 6 : 4}" class="${i === qs.length - 1 ? 'is-last' : ''}"/>`).join('')}
    </svg>`;
  }

  const sessions = d.sessions.length
    ? `<ul class="rlist">${d.sessions
        .map(
          (s) => `<li><a class="ritem" href="#/sessions/${esc(s.id)}">
            <span class="ritem__body">
              <span class="ritem__name">${esc(relativeDay(s.localDate))} · ${esc(formatTime(s.startedAt))}</span>
              <span class="ritem__meta">${s.totals.reps} ${esc(pt('common.reps'))} · ${s.totals.exercisesDone}/${s.totals.exercisesPlanned} ${esc(pt('common.exercises'))}${s.hasVideo ? ` · ${icon('video')}` : ''}</span>
            </span>
            ${qualityChip(s.totals.quality)}
            ${
              s.review
                ? `<span class="rstate rstate--done" title="${esc(pt('patient.reviewed'))}">${'★'.repeat(s.review.rating)}<span class="rstate__off">${'★'.repeat(5 - s.review.rating)}</span></span>`
                : `<span class="rstate">${esc(pt('patient.toReview'))}</span>`
            }
            ${icon('chev')}
          </a></li>`,
        )
        .join('')}</ul>`
    : `<p class="pro-muted">${esc(pt('patient.noSessions'))}</p>`;

  box.innerHTML = `
    <div class="pro-cols">
      <section class="card pro-panel">
        <h2 class="card__title">${esc(pt('patient.calendar'))}</h2>
        <div class="cal">
          <div class="cal__head">${d.calendar
            .slice(0, 7)
            .map((c) => `<span>${esc(pt(`day.${dayOfWeek(c.date)}` as ProKey))}</span>`)
            .join('')}</div>
          ${weeks.map((w) => `<div class="cal__week">${w}</div>`).join('')}
        </div>
        <div class="cal__legend">${legend}</div>
      </section>
      <section class="card pro-panel">
        <h2 class="card__title">${esc(pt('patient.trend'))}</h2>
        ${trend}
      </section>
    </div>
    <section class="card pro-panel">
      <h2 class="card__title">${esc(pt('patient.sessions'))}</h2>
      ${sessions}
    </section>`;
}

/** The patient's file: identity, area, language, private notes, status. */
function renderInfo(box: HTMLElement, d: PatientDetailDto): void {
  const p = d.patient;
  const opt = (v: string, label: string, cur: string) =>
    `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  box.innerHTML = `
    <form id="pinfo" class="card form pro-form">
      <div class="field-row">
        <label class="field"><span class="field__label">${esc(pt('new.firstName'))}</span>
          <input class="input" name="firstName" required maxlength="80" value="${esc(p.firstName)}" /></label>
        <label class="field"><span class="field__label">${esc(pt('new.lastName'))}</span>
          <input class="input" name="lastName" maxlength="80" value="${esc(p.lastName)}" /></label>
      </div>
      <div class="field-row">
        <label class="field"><span class="field__label">${esc(pt('new.birthYear'))}</span>
          <input class="input" name="birthYear" type="number" min="1900" max="2025" value="${p.birthYear ?? ''}" /></label>
        <label class="field"><span class="field__label">${esc(pt('new.locale'))}</span>
          <span class="select"><select name="locale">${LANGS.map((l) => opt(l, pt(`lang.${l}`), p.locale)).join('')}</select></span></label>
      </div>
      <div class="field-row">
        <label class="field"><span class="field__label">${esc(pt('new.area'))}</span>
          <span class="select"><select name="area">${AREAS.map((a) => opt(a, pt(`area.${a}`), p.area)).join('')}</select></span></label>
        <label class="field"><span class="field__label">${esc(pt('info.status'))}</span>
          <span class="select"><select name="status">
            ${opt('active', pt('info.active'), p.status)}${opt('paused', pt('info.paused'), p.status)}${opt('archived', pt('info.archived'), p.status)}
          </select></span></label>
      </div>
      <label class="field"><span class="field__label">${esc(pt('new.condition'))}</span>
        <textarea class="input textarea" name="conditionNote" rows="4" maxlength="2000">${esc(p.conditionNote)}</textarea></label>
      <div class="form-actions"><button class="btn btn--primary" type="submit">${esc(pt('info.save'))}</button></div>
    </form>
    <section class="card danger">
      <h2 class="card__title">${esc(pt('danger.title'))}</h2>
      ${
        staff().staff.role === 'owner'
          ? `<div class="danger__row">
               <p>${esc(pt('danger.exportLead'))}</p>
               <button type="button" id="p-export" class="btn btn--secondary">${esc(pt('danger.export'))}</button>
             </div>
             <div class="danger__row danger__row--erase">
               <p>${esc(pt('danger.deleteLead'))}</p>
               <label class="field"><span class="field__label">${esc(pt('danger.deleteType', { name: p.firstName }))}</span>
                 <input id="p-erase-name" class="input" autocomplete="off" spellcheck="false" /></label>
               <button type="button" id="p-erase" class="btn btn--danger" disabled>${esc(pt('danger.delete'))}</button>
             </div>`
          : `<p class="pro-muted">${esc(pt('danger.ownerOnly'))}</p>`
      }
    </section>`;
  wireDanger(box, d);
  const form = box.querySelector<HTMLFormElement>('#pinfo')!;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (v.status === 'archived' && p.status !== 'archived' && !confirm(pt('info.archiveConfirm'))) return;
    void busy(form.querySelector('button'), async () => {
      try {
        await patch(`/pro/patients/${p.id}`, {
          firstName: v.firstName,
          lastName: v.lastName,
          birthYear: v.birthYear ? Number(v.birthYear) : null,
          locale: v.locale,
          area: v.area,
          status: v.status,
          conditionNote: v.conditionNote,
        });
        toast(pt('info.saved'));
        if (v.status === 'archived') go('#/patients');
        else go(`#/patients/${p.id}`);
      } catch (err) {
        toast(errorMessage(err));
      }
    });
  });
}

/** Owner-only: export the whole file, or erase it after typing the first name. */
function wireDanger(box: HTMLElement, d: PatientDetailDto): void {
  const p = d.patient;
  box.querySelector<HTMLButtonElement>('#p-export')?.addEventListener('click', (e) => {
    void busy(e.currentTarget as HTMLButtonElement, async () => {
      try {
        const data = await get<PatientExportDto>(`/pro/patients/${p.id}/export`);
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        const slug = `${p.firstName}-${p.lastName}`.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        a.download = `patient-${slug || p.id}-${localDateOf()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      } catch (err) {
        toast(errorMessage(err));
      }
    });
  });
  const input = box.querySelector<HTMLInputElement>('#p-erase-name');
  const erase = box.querySelector<HTMLButtonElement>('#p-erase');
  input?.addEventListener('input', () => {
    erase!.disabled = input.value.trim().toLowerCase() !== p.firstName.trim().toLowerCase();
  });
  erase?.addEventListener('click', () => {
    void busy(erase, async () => {
      try {
        await del(`/pro/patients/${p.id}`, { confirmName: input!.value });
        toast(pt('danger.deleted'));
        go('#/patients');
      } catch (err) {
        toast(errorMessage(err));
      }
    });
  });
}
