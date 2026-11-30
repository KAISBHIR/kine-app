import type { NewPatientBody } from '../../api/types';
import { post } from '../../api/client';
import { go } from '../main';
import { pt } from '../strings';
import { busy, errorMessage, esc, render } from '../ui';

export const AREAS = ['shoulder', 'knee', 'hip', 'ankle', 'back', 'other'] as const;
export const LANGS = ['fr', 'ar', 'en'] as const;

export function showNewPatient(): void {
  const el = render(`
    <a class="back-link" href="#/patients">${esc(pt('patient.back'))}</a>
    <header class="pro-head"><h1>${esc(pt('new.title'))}</h1></header>
    <form id="newp" class="card form pro-form">
      <div class="field-row">
        <label class="field"><span class="field__label">${esc(pt('new.firstName'))}</span>
          <input class="input" name="firstName" required maxlength="80" autocomplete="off" /></label>
        <label class="field"><span class="field__label">${esc(pt('new.lastName'))}</span>
          <input class="input" name="lastName" maxlength="80" autocomplete="off" /></label>
      </div>
      <div class="field-row">
        <label class="field"><span class="field__label">${esc(pt('new.birthYear'))}</span>
          <input class="input" name="birthYear" type="number" min="1900" max="2025" inputmode="numeric" /></label>
        <label class="field"><span class="field__label">${esc(pt('new.locale'))}</span>
          <span class="select"><select name="locale">${LANGS.map((l) => `<option value="${l}">${esc(pt(`lang.${l}`))}</option>`).join('')}</select></span></label>
      </div>
      <label class="field"><span class="field__label">${esc(pt('new.area'))}</span>
        <span class="select"><select name="area">${AREAS.map((a) => `<option value="${a}">${esc(pt(`area.${a}`))}</option>`).join('')}</select></span></label>
      <label class="field"><span class="field__label">${esc(pt('new.condition'))}</span>
        <textarea class="input textarea" name="conditionNote" rows="3" maxlength="2000"></textarea></label>
      <p id="newp-error" class="error" role="alert" hidden></p>
      <div class="form-actions">
        <a class="btn btn--secondary" href="#/patients">${esc(pt('new.cancel'))}</a>
        <button class="btn btn--primary" type="submit">${esc(pt('new.create'))}</button>
      </div>
    </form>`);

  const form = el.querySelector<HTMLFormElement>('#newp')!;
  form.querySelector<HTMLInputElement>('input')!.focus();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const body: NewPatientBody = {
      firstName: d.firstName ?? '',
      lastName: d.lastName ?? '',
      birthYear: d.birthYear ? Number(d.birthYear) : null,
      area: d.area,
      locale: d.locale,
      conditionNote: d.conditionNote ?? '',
    };
    void busy(form.querySelector('button[type="submit"]'), async () => {
      try {
        const { id } = await post<{ id: string }>('/pro/patients', body);
        // Straight to the programme: a patient without one cannot start.
        go(`#/patients/${id}/program`);
      } catch (err) {
        const box = el.querySelector<HTMLElement>('#newp-error')!;
        box.textContent = errorMessage(err);
        box.hidden = false;
      }
    });
  });
}
