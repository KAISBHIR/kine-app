import { exerciseName } from '@kine/shared';
import { listExercises } from '@kine/exercise-library';
import type { PatientDetailDto, ProgramDto, ProgramItemDto } from '../../api/types';
import { put } from '../../api/client';
import { localDateOf } from '../../api/schedule';
import { getLocale } from '../../i18n';
import { exerciseIllustration } from '../../illustrations';
import { exercisePosition } from '../../profile';
import { go } from '../app';
import { pt, type ProKey } from '../strings';
import { busy, errorMessage, esc, icon, toast } from '../ui';

/** Sensible starting points per rehab area; the physio edits from there. */
const DEFAULT_ITEMS: Record<string, string[]> = {
  shoulder: ['seated_shoulder_abduction', 'seated_overhead_reach', 'seated_elbow_flexion'],
  back: ['seated_overhead_reach', 'seated_shoulder_abduction'],
  knee: ['seated_knee_extension', 'sit_to_stand', 'straight_leg_raise'],
  hip: ['sit_to_stand', 'standing_hip_abduction', 'straight_leg_raise'],
  ankle: ['seated_knee_extension', 'heel_raises', 'sit_to_stand'],
  other: ['seated_shoulder_abduction', 'seated_elbow_flexion'],
};

/** Monday-first, the way a clinic week reads. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function renderProgramEditor(box: HTMLElement, d: PatientDetailDto): void {
  const current: ProgramDto | null = d.program;
  const state = {
    title: current?.title ?? '',
    startDate: current?.startDate ?? localDateOf(),
    endDate: current?.endDate ?? '',
    days: new Set<number>(current?.daysOfWeek ?? [1, 3, 5]),
    notes: current?.notes ?? '',
    items: (current?.items ?? (DEFAULT_ITEMS[d.patient.area] ?? DEFAULT_ITEMS.shoulder!).map(
      (exerciseId): ProgramItemDto => ({ exerciseId, targetReps: 10, sets: 1 }),
    )).map((i) => ({ ...i })),
  };

  // Seated first, then standing, then lying: the order a patient's day goes.
  const order = { seated: 0, standing: 1, lying: 2 } as const;
  const exercises = listExercises().sort(
    (a, b) => order[exercisePosition(a.id)] - order[exercisePosition(b.id)],
  );
  const name = (id: string) => {
    const def = exercises.find((e) => e.id === id);
    return def ? exerciseName(def.nameKey, getLocale()) : id;
  };

  box.innerHTML = `
    <form id="prog" class="card form pro-form">
      ${current ? `<p class="pro-note">${esc(pt('program.history'))}</p>` : `<p class="pro-note pro-note--warn">${esc(pt('program.none'))}</p>`}
      <label class="field"><span class="field__label">${esc(pt('program.name'))}</span>
        <input class="input" name="title" maxlength="120" placeholder="${esc(pt('program.namePh'))}" value="${esc(state.title)}" /></label>
      <div class="field-row">
        <label class="field"><span class="field__label">${esc(pt('program.start'))}</span>
          <input class="input" name="startDate" type="date" required value="${esc(state.startDate)}" /></label>
        <label class="field"><span class="field__label">${esc(pt('program.end'))}</span>
          <input class="input" name="endDate" type="date" value="${esc(state.endDate)}" /></label>
      </div>
      <fieldset class="field">
        <legend class="field__label">${esc(pt('program.days'))} <span id="perweek" class="field__opt"></span></legend>
        <div class="days">${WEEK.map(
          (dw) =>
            `<button type="button" class="days__btn" data-day="${dw}" aria-pressed="${state.days.has(dw)}" title="${esc(pt(`dayLong.${dw}` as ProKey))}">${esc(pt(`day.${dw}` as ProKey))}<span class="sr"> ${esc(pt(`dayLong.${dw}` as ProKey))}</span></button>`,
        ).join('')}</div>
      </fieldset>
      <fieldset class="field">
        <legend class="field__label">${esc(pt('program.exercises'))}</legend>
        <ol id="items" class="items"></ol>
        <div class="items__add">
          <span class="select"><select id="add-ex" aria-label="${esc(pt('program.add'))}">${exercises
            .map((e) => `<option value="${e.id}">${esc(name(e.id))} — ${esc(pt(`position.${exercisePosition(e.id)}`))}</option>`)
            .join('')}</select></span>
          <button type="button" id="add-btn" class="btn btn--secondary">${icon('plus')}${esc(pt('program.add'))}</button>
        </div>
        <small class="field__hint">${esc(pt('program.draft'))}</small>
      </fieldset>
      <label class="field"><span class="field__label">${esc(pt('program.notes'))}</span>
        <textarea class="input textarea" name="notes" rows="2" maxlength="1000" placeholder="${esc(pt('program.notesPh'))}">${esc(state.notes)}</textarea></label>
      <p id="prog-error" class="error" role="alert" hidden></p>
      <div class="form-actions"><button class="btn btn--primary" type="submit">${esc(pt('program.save'))}</button></div>
    </form>`;

  const list = box.querySelector<HTMLOListElement>('#items')!;
  const perWeek = box.querySelector<HTMLElement>('#perweek')!;
  const drawItems = () => {
    list.innerHTML = state.items
      .map(
        (it, i) => `<li class="item">
          <span class="illus illus--sm">${exerciseIllustration(it.exerciseId)}</span>
          <span class="item__name">${esc(name(it.exerciseId))}<small>${esc(pt(`position.${exercisePosition(it.exerciseId)}`))}</small></span>
          <label class="item__num"><small>${esc(pt('program.reps'))}</small>
            <input class="input" type="number" min="1" max="50" value="${it.targetReps}" data-i="${i}" data-k="targetReps" /></label>
          <label class="item__num"><small>${esc(pt('program.sets'))}</small>
            <input class="input" type="number" min="1" max="6" value="${it.sets}" data-i="${i}" data-k="sets" /></label>
          <span class="item__tools">
            <button type="button" class="tool" data-act="up" data-i="${i}" aria-label="${esc(pt('program.up'))}" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="tool" data-act="down" data-i="${i}" aria-label="${esc(pt('program.down'))}" ${i === state.items.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="tool tool--danger" data-act="remove" data-i="${i}" aria-label="${esc(pt('program.remove'))}">✕</button>
          </span>
        </li>`,
      )
      .join('');
    perWeek.textContent = state.days.size ? `· ${pt('program.perWeek', { n: state.days.size })}` : '';
  };
  drawItems();

  list.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement;
    const i = Number(input.dataset.i);
    const k = input.dataset.k as 'targetReps' | 'sets';
    if (state.items[i] && k) state.items[i]![k] = Number(input.value);
  });
  list.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
    if (!btn) return;
    const i = Number(btn.dataset.i);
    const act = btn.dataset.act;
    const items = state.items;
    if (act === 'remove') items.splice(i, 1);
    if (act === 'up' && i > 0) [items[i - 1], items[i]] = [items[i]!, items[i - 1]!];
    if (act === 'down' && i < items.length - 1) [items[i + 1], items[i]] = [items[i]!, items[i + 1]!];
    drawItems();
  });
  box.querySelector('#add-btn')!.addEventListener('click', () => {
    const id = box.querySelector<HTMLSelectElement>('#add-ex')!.value;
    state.items.push({ exerciseId: id, targetReps: 10, sets: 1 });
    drawItems();
  });
  for (const b of box.querySelectorAll<HTMLButtonElement>('.days__btn')) {
    b.addEventListener('click', () => {
      const dw = Number(b.dataset.day);
      if (state.days.has(dw)) state.days.delete(dw);
      else state.days.add(dw);
      b.setAttribute('aria-pressed', String(state.days.has(dw)));
      drawItems();
    });
  }

  const form = box.querySelector<HTMLFormElement>('#prog')!;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const err = box.querySelector<HTMLElement>('#prog-error')!;
    err.hidden = true;
    if (state.days.size === 0) return fail(err, pt('program.needDay'));
    if (state.items.length === 0) return fail(err, pt('program.needEx'));
    const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    void busy(form.querySelector('button[type="submit"]'), async () => {
      try {
        await put(`/pro/patients/${d.patient.id}/program`, {
          title: v.title,
          startDate: v.startDate,
          endDate: v.endDate || null,
          daysOfWeek: [...state.days],
          notes: v.notes,
          items: state.items,
        });
        toast(pt('program.saved'));
        go(`#/patients/${d.patient.id}`);
      } catch (ex) {
        fail(err, errorMessage(ex));
      }
    });
  });
}

function fail(el: HTMLElement, text: string): void {
  el.textContent = text;
  el.hidden = false;
}
