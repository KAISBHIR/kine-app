import type { StaffMeDto } from '../../api/types';
import { ApiError, post } from '../../api/client';
import { signedIn } from '../app';
import { pt } from '../strings';
import { busy, errorMessage, esc } from '../ui';
import { showRecoveryKey } from './key';

type Mode = 'login' | 'signup' | 'recover';

/** Sign in, create a centre, or get back in with the recovery key. */
export function showAuth(mode: Mode, error?: unknown): void {
  const root = document.getElementById('pro-root')!;
  const title = mode === 'signup' ? 'auth.signupTitle' : mode === 'recover' ? 'auth.recoverTitle' : 'auth.loginTitle';
  const lead = mode === 'signup' ? 'auth.signupLead' : mode === 'recover' ? 'auth.recoverLead' : 'auth.loginLead';
  const submit = mode === 'signup' ? 'auth.signup' : mode === 'recover' ? 'auth.recover' : 'auth.login';

  const fields =
    mode === 'signup'
      ? `<label class="field"><span class="field__label">${esc(pt('auth.centerName'))}</span>
           <input class="input" name="centerName" required minlength="2" autocomplete="organization" /></label>
         <label class="field"><span class="field__label">${esc(pt('auth.yourName'))}</span>
           <input class="input" name="name" required minlength="2" autocomplete="name" /></label>
         ${emailField()}
         ${passwordField('password', 'auth.password', true)}
         <label class="terms"><input type="checkbox" name="acceptTerms" required />
           <span>${esc(pt('auth.acceptTerms'))
             .replace('{terms}', `<a href="/terms.html" target="_blank" rel="noopener">${esc(pt('auth.terms'))}</a>`)
             .replace('{privacy}', `<a href="/privacy.html" target="_blank" rel="noopener">${esc(pt('auth.privacyLink'))}</a>`)}</span></label>`
      : mode === 'recover'
        ? `${emailField()}
           <label class="field"><span class="field__label">${esc(pt('auth.recoveryKey'))}</span>
             <input class="input input--key" name="recoveryKey" required minlength="16" autocomplete="off" spellcheck="false" dir="ltr" placeholder="XXXX-XXXX-XXXX-XXXX" /></label>
           ${passwordField('newPassword', 'auth.newPassword', true)}`
        : `${emailField()}${passwordField('password', 'auth.password', false)}`;

  root.innerHTML = `
    <div class="auth">
      <div class="auth__panel">
        <div class="auth__brand">
          <svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="currentColor"/><circle cx="11.5" cy="9" r="2.6" fill="#fff"/><path d="M11.5 13v8h7.5l5-4.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span>${esc(pt('brand'))}</span>
        </div>
        <h1>${esc(pt(title))}</h1>
        <p class="lead">${esc(pt(lead))}</p>
        <form id="auth-form" class="form auth__form">
          ${fields}
          <p id="auth-error" class="error" role="alert" hidden></p>
          <button class="btn btn--primary btn--block" type="submit">${esc(pt(submit))}</button>
        </form>
        ${mode === 'login' ? `<button class="link auth__switch" data-go="recover">${esc(pt('auth.forgot'))}</button>` : ''}
        ${mode === 'recover' ? `<p class="auth__privacy">${esc(pt('auth.noKey'))}</p>` : ''}
        <button class="link auth__switch" data-go="${mode === 'login' ? 'signup' : 'login'}">${esc(pt(mode === 'login' ? 'auth.noAccount' : 'auth.haveAccount'))}</button>
        <p class="auth__privacy">${esc(pt('auth.privacy'))}</p>
      </div>
      <div class="auth__art" aria-hidden="true">
        <div class="auth__card auth__card--1"><b>${esc(pt('patient.tabProgram'))}</b><span>${esc(pt('program.days'))}</span></div>
        <div class="auth__card auth__card--2"><b>${esc(pt('today.kpiAdherence'))}</b><span>${esc(pt('patient.calendar'))}</span></div>
        <div class="auth__card auth__card--3"><b>★★★★★</b><span>${esc(pt('review.title'))}</span></div>
      </div>
    </div>`;

  const form = document.getElementById('auth-form') as HTMLFormElement;
  const errEl = document.getElementById('auth-error')!;
  if (error) {
    errEl.textContent = errorMessage(error);
    errEl.hidden = false;
  }
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-go]')) {
    b.addEventListener('click', () => showAuth(b.dataset.go as Mode));
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data: Record<string, unknown> = Object.fromEntries(new FormData(form));
    if (mode === 'signup') data.acceptTerms = data.acceptTerms === 'on';
    void busy(form.querySelector('button[type="submit"]'), async () => {
      errEl.hidden = true;
      try {
        const path = mode === 'signup' ? '/staff/signup' : mode === 'recover' ? '/staff/recover' : '/staff/login';
        const me = await post<StaffMeDto>(path, data);
        if (me.recoveryKey) {
          showRecoveryKey(me.recoveryKey, me.center.name, () => void enter(me));
          return;
        }
        await enter(me);
      } catch (err) {
        errEl.textContent = authError(err);
        errEl.hidden = false;
      }
    });
  });
  form.querySelector<HTMLInputElement>('input')?.focus();
}

/** Into the dashboard — through the password change first if it is still temporary. */
export async function enter(me: StaffMeDto): Promise<void> {
  if (me.staff.mustChangePassword) {
    showForcedPassword();
    return;
  }
  await signedIn(me);
}

/** A colleague's first sign-in: the temporary password must go. */
function showForcedPassword(): void {
  const root = document.getElementById('pro-root')!;
  root.innerHTML = `
    <div class="auth auth--single">
      <div class="auth__panel">
        <h1>${esc(pt('pw.forcedTitle'))}</h1>
        <p class="lead">${esc(pt('pw.forcedLead'))}</p>
        <form id="pw-form" class="form auth__form">
          ${passwordField('currentPassword', 'pw.current', false)}
          ${passwordField('newPassword', 'pw.new', true)}
          <p id="pw-error" class="error" role="alert" hidden></p>
          <button class="btn btn--primary btn--block" type="submit">${esc(pt('pw.save'))}</button>
        </form>
      </div>
    </div>`;
  const form = document.getElementById('pw-form') as HTMLFormElement;
  const errEl = document.getElementById('pw-error')!;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    void busy(form.querySelector('button[type="submit"]'), async () => {
      try {
        await signedIn(await post<StaffMeDto>('/staff/password', data));
      } catch (err) {
        errEl.textContent = err instanceof ApiError && err.code === 'bad_credentials' ? pt('pw.bad') : errorMessage(err);
        errEl.hidden = false;
      }
    });
  });
}

function emailField(): string {
  return `<label class="field"><span class="field__label">${esc(pt('auth.email'))}</span>
    <input class="input" name="email" type="email" required autocomplete="username" /></label>`;
}

function passwordField(name: string, label: Parameters<typeof pt>[0], isNew: boolean): string {
  return `<label class="field"><span class="field__label">${esc(pt(label))}</span>
    <input class="input" name="${name}" type="password" required ${isNew ? 'minlength="8"' : ''}
      autocomplete="${isNew ? 'new-password' : 'current-password'}" />
    ${isNew ? `<small class="field__hint">${esc(pt('auth.passwordHint'))}</small>` : ''}</label>`;
}

function authError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'bad_credentials') return pt('auth.bad');
    if (err.code === 'bad_recovery') return pt('auth.badRecovery');
    if (err.code === 'email_taken') return pt('auth.taken');
    if (err.code === 'too_many_attempts') return pt('auth.tooMany');
    if (err.code === 'terms_required') return pt('auth.termsRequired');
  }
  return errorMessage(err);
}
