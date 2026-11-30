import type { StaffMeDto, TeamMemberDto } from '../../api/types';
import { ApiError, del, get, patch, post } from '../../api/client';
import { formatDate } from '../../app/format';
import { refreshShell, staff } from '../main';
import { pt } from '../strings';
import { avatar, busy, errorMessage, esc, failure, loading, render, toast, navId, stale } from '../ui';
import { readablePassword } from './access';

export async function showSettings(): Promise<void> {
  const nav = navId();
  loading();
  let team: TeamMemberDto[];
  try {
    team = await get<TeamMemberDto[]>('/pro/team');
  } catch (e) {
    if (!stale(nav)) failure(e);
    return;
  }
  if (stale(nav)) return;
  const me = staff();
  const owner = me.staff.role === 'owner';

  const el = render(`
    <header class="pro-head"><h1>${esc(pt('settings.title'))}</h1></header>

    <section class="card pro-panel">
      <h2 class="card__title">${esc(pt('settings.account'))}</h2>
      <p class="pro-muted">${esc(me.staff.name)} · ${esc(me.staff.email)} · ${esc(pt(owner ? 'settings.owner' : 'settings.physio'))}</p>
      <div class="pro-cols">
        <form id="pw" class="form">
          <h3 class="sub">${esc(pt('settings.passwordTitle'))}</h3>
          <label class="field"><span class="field__label">${esc(pt('pw.current'))}</span>
            <input class="input" name="currentPassword" type="password" required autocomplete="current-password" /></label>
          <label class="field"><span class="field__label">${esc(pt('pw.new'))}</span>
            <input class="input" name="newPassword" type="password" required minlength="8" autocomplete="new-password" />
            <small class="field__hint">${esc(pt('auth.passwordHint'))}</small></label>
          <button class="btn btn--secondary" type="submit">${esc(pt('pw.save'))}</button>
        </form>
        <form id="key" class="form">
          <h3 class="sub">${esc(pt('settings.keyTitle'))}</h3>
          <p class="pro-muted">${esc(pt('settings.keyLead'))}</p>
          <label class="field"><span class="field__label">${esc(pt('settings.keyPassword'))}</span>
            <input class="input" name="password" type="password" required autocomplete="current-password" /></label>
          <div id="key-out"></div>
          <button class="btn btn--secondary" type="submit">${esc(pt('settings.keyNew'))}</button>
        </form>
      </div>
    </section>

    ${
      owner
        ? `<section class="card pro-panel">
            <h2 class="card__title">${esc(pt('settings.center'))}</h2>
            <form id="center" class="form form--inline">
              <label class="field"><span class="field__label">${esc(pt('settings.centerName'))}</span>
                <input class="input" name="name" required minlength="2" maxlength="120" value="${esc(me.center.name)}" /></label>
              <button class="btn btn--secondary" type="submit">${esc(pt('info.save'))}</button>
            </form>
          </section>`
        : ''
    }

    <section class="card pro-panel">
      <h2 class="card__title">${esc(pt('settings.team'))}</h2>
      <p class="pro-muted">${esc(pt('settings.teamLead'))}</p>
      <ul class="team">${team
        .map(
          (m) => `<li class="team__row">
            ${avatar(...(splitName(m.name) as [string, string]))}
            <span class="team__body">
              <b>${esc(m.name)}${m.id === me.staff.id ? ` <span class="pro-muted">(${esc(pt('settings.you'))})</span>` : ''}</b>
              <small>${esc(m.email)} · ${esc(pt(m.role === 'owner' ? 'settings.owner' : 'settings.physio'))}${m.mustChangePassword ? ` · ${esc(pt('settings.pending'))}` : ''} · ${esc(pt('settings.reviews', { n: m.reviews }))} · ${esc(formatDate(m.createdAt, { weekday: undefined }))}</small>
            </span>
            ${owner && m.role !== 'owner' ? `<button class="link link--danger" data-remove="${esc(m.id)}" data-name="${esc(m.name)}">${esc(pt('settings.remove'))}</button>` : ''}
          </li>`,
        )
        .join('')}</ul>
      ${
        owner
          ? `<form id="add" class="form team__add">
              <h3 class="sub">${esc(pt('settings.addTitle'))}</h3>
              <div class="field-row">
                <label class="field"><span class="field__label">${esc(pt('settings.addName'))}</span>
                  <input class="input" name="name" required minlength="2" autocomplete="off" /></label>
                <label class="field"><span class="field__label">${esc(pt('settings.addEmail'))}</span>
                  <input class="input" name="email" type="email" required autocomplete="off" /></label>
              </div>
              <label class="field"><span class="field__label">${esc(pt('settings.addPassword'))}</span>
                <span class="pw"><input class="input" name="password" required minlength="8" autocomplete="off" spellcheck="false" value="${esc(readablePassword(10))}" />
                <button type="button" class="btn btn--secondary" id="add-gen">${esc(pt('access.generate'))}</button></span></label>
              <button class="btn btn--primary" type="submit">${esc(pt('settings.add'))}</button>
            </form>`
          : ''
      }
    </section>`);

  const pw = el.querySelector<HTMLFormElement>('#pw')!;
  pw.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(pw)) as Record<string, string>;
    void busy(pw.querySelector('button'), async () => {
      try {
        await post<StaffMeDto>('/staff/password', v);
        pw.reset();
        toast(pt('pw.saved'));
      } catch (err) {
        toast(err instanceof ApiError && err.code === 'bad_credentials' ? pt('pw.bad') : errorMessage(err));
      }
    });
  });

  const key = el.querySelector<HTMLFormElement>('#key')!;
  key.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(key)) as Record<string, string>;
    void busy(key.querySelector('button[type="submit"]'), async () => {
      try {
        const { recoveryKey } = await post<{ recoveryKey: string }>('/staff/recovery-key', v);
        key.querySelector('#key-out')!.innerHTML = `<p class="keypanel__key" dir="ltr">${esc(recoveryKey)}</p><p class="pro-note pro-note--warn">${esc(pt('key.lead'))}</p>`;
        key.querySelector<HTMLInputElement>('input[name="password"]')!.value = '';
      } catch (err) {
        toast(err instanceof ApiError && err.code === 'bad_credentials' ? pt('pw.bad') : errorMessage(err));
      }
    });
  });

  const center = el.querySelector<HTMLFormElement>('#center');
  center?.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(center)) as Record<string, string>;
    void busy(center.querySelector('button'), async () => {
      try {
        refreshShell(await patch<StaffMeDto>('/pro/center', v));
        toast(pt('settings.centerSaved'));
      } catch (err) {
        toast(errorMessage(err));
      }
    });
  });

  for (const b of el.querySelectorAll<HTMLButtonElement>('[data-remove]')) {
    b.addEventListener('click', () => {
      if (!confirm(pt('settings.removeConfirm', { name: b.dataset.name ?? '' }))) return;
      void del(`/pro/team/${b.dataset.remove}`)
        .then(() => {
          toast(pt('settings.removed'));
          void showSettings();
        })
        .catch((err) => toast(errorMessage(err)));
    });
  }

  const add = el.querySelector<HTMLFormElement>('#add');
  el.querySelector('#add-gen')?.addEventListener('click', () => {
    add!.querySelector<HTMLInputElement>('input[name="password"]')!.value = readablePassword(10);
  });
  add?.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(add)) as Record<string, string>;
    void busy(add.querySelector('button[type="submit"]'), async () => {
      try {
        await post('/pro/team', v);
        toast(pt('settings.added'));
        void showSettings();
      } catch (err) {
        toast(err instanceof ApiError && err.code === 'email_taken' ? pt('auth.taken') : errorMessage(err));
      }
    });
  });
}

function splitName(name: string): [string, string] {
  // "Dr Sarah Haddad" → initials from the person, not the title.
  const parts = name.replace(/^(dr|pr|mme|m)\.?\s+/i, '').split(/\s+/);
  return [parts[0] ?? '', parts.slice(1).join(' ')];
}
