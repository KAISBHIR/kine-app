import type { StaffMeDto } from '../../api/types';
import { ApiError, post } from '../../api/client';
import { signedIn } from '../main';
import { pt } from '../strings';
import { busy, errorMessage, esc } from '../ui';

/** Sign in, or create a centre (the owner physiotherapist's account). */
export function showAuth(mode: 'login' | 'signup', error?: unknown): void {
  const root = document.getElementById('pro-root')!;
  const signup = mode === 'signup';
  root.innerHTML = `
    <div class="auth">
      <div class="auth__panel">
        <div class="auth__brand">
          <svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="currentColor"/><circle cx="11.5" cy="9" r="2.6" fill="#fff"/><path d="M11.5 13v8h7.5l5-4.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span>${esc(pt('brand'))}</span>
        </div>
        <h1>${esc(pt(signup ? 'auth.signupTitle' : 'auth.loginTitle'))}</h1>
        <p class="lead">${esc(pt(signup ? 'auth.signupLead' : 'auth.loginLead'))}</p>
        <form id="auth-form" class="form auth__form">
          ${
            signup
              ? `<label class="field"><span class="field__label">${esc(pt('auth.centerName'))}</span>
                   <input class="input" name="centerName" required minlength="2" autocomplete="organization" /></label>
                 <label class="field"><span class="field__label">${esc(pt('auth.yourName'))}</span>
                   <input class="input" name="name" required minlength="2" autocomplete="name" /></label>`
              : ''
          }
          <label class="field"><span class="field__label">${esc(pt('auth.email'))}</span>
            <input class="input" name="email" type="email" required autocomplete="username" /></label>
          <label class="field"><span class="field__label">${esc(pt('auth.password'))}</span>
            <input class="input" name="password" type="password" required ${signup ? 'minlength="8"' : ''}
              autocomplete="${signup ? 'new-password' : 'current-password'}" />
            ${signup ? `<small class="field__hint">${esc(pt('auth.passwordHint'))}</small>` : ''}</label>
          <p id="auth-error" class="error" role="alert" hidden></p>
          <button class="btn btn--primary btn--block" type="submit">${esc(pt(signup ? 'auth.signup' : 'auth.login'))}</button>
        </form>
        <button id="auth-switch" class="link auth__switch">${esc(pt(signup ? 'auth.haveAccount' : 'auth.noAccount'))}</button>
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
  document.getElementById('auth-switch')!.addEventListener('click', () => showAuth(signup ? 'login' : 'signup'));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    void busy(button, async () => {
      errEl.hidden = true;
      try {
        const me = await post<StaffMeDto>(signup ? '/staff/signup' : '/staff/login', data);
        await signedIn(me);
      } catch (err) {
        errEl.textContent =
          err instanceof ApiError && err.code === 'bad_credentials'
            ? pt('auth.bad')
            : err instanceof ApiError && err.code === 'email_taken'
              ? pt('auth.taken')
              : err instanceof ApiError && err.code === 'too_many_attempts'
                ? pt('auth.tooMany')
                : errorMessage(err);
        errEl.hidden = false;
      }
    });
  });
  form.querySelector<HTMLInputElement>('input')?.focus();
}
