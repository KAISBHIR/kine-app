import { ApiError } from '../api/client';
import { els } from '../app/dom';
import { showScreen } from '../app/router';
import { t } from '../i18n';
import { joinWithCode, joinWithEmail } from '../patient/account';

/**
 * The three ways a patient of a centre gets in — whichever their physio
 * gave them. A QR code / link needs no screen at all: it opens the app with
 * #join=… and signs in directly.
 */
export function configureWelcome(opts: { onSignedIn: () => Promise<void>; onDemo: () => void }): void {
  els.codeInput.addEventListener('input', () => {
    // "123456" → "123 456": easier to read back for an older patient.
    const digits = els.codeInput.value.replace(/\D/g, '').slice(0, 6);
    els.codeInput.value = digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
  });

  els.formCode.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = els.codeInput.value.replace(/\D/g, '');
    if (code.length !== 6) {
      showError(t('welcome.codeShort'));
      els.codeInput.focus();
      return;
    }
    void attempt(() => joinWithCode(code), opts.onSignedIn, els.formCode);
  });

  els.formEmail.addEventListener('submit', (e) => {
    e.preventDefault();
    const email = els.emailInput.value.trim();
    const password = els.passwordInput.value;
    if (!email || !password) {
      showError(t('welcome.emailMissing'));
      return;
    }
    void attempt(() => joinWithEmail(email, password), opts.onSignedIn, els.formEmail);
  });

  els.btnDemo.addEventListener('click', opts.onDemo);
}

export function showWelcome(error?: string): void {
  els.welcomeError.hidden = true;
  if (error) showError(error);
  showScreen('welcome');
}

async function attempt(fn: () => Promise<void>, onSignedIn: () => Promise<void>, form: HTMLFormElement): Promise<void> {
  els.welcomeError.hidden = true;
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (button) button.disabled = true;
  try {
    await fn();
    els.codeInput.value = '';
    els.passwordInput.value = '';
    await onSignedIn();
  } catch (e) {
    showError(errorText(e));
  } finally {
    if (button) button.disabled = false;
  }
}

export function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return t('error.generic');
  if (e.status === 0) return t('error.offline');
  if (e.code === 'too_many_attempts') return t('welcome.tooMany');
  if (e.code === 'invalid_code') return t('welcome.badCode');
  if (e.code === 'invalid_link') return t('welcome.badLink');
  if (e.code === 'bad_credentials') return t('welcome.badEmail');
  return t('error.generic');
}

function showError(text: string): void {
  els.welcomeError.textContent = text;
  els.welcomeError.hidden = false;
}
