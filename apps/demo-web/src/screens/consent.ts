import { els } from '../app/dom';
import { showScreen } from '../app/router';
import { getLocale, t } from '../i18n';
import { account } from '../patient/account';

/**
 * Plain-language consent, before anything reaches the centre: what is sent,
 * who sees it, where and how long, and that it can be withdrawn. The server
 * refuses uploads until the patient agrees to the current version.
 */
export function showConsent(): void {
  const center = account()?.center.name ?? '';
  els.consentLead.textContent = t('consent.lead', { center });
  els.consentWhat.textContent = t('consent.what');
  els.consentWho.textContent = t('consent.who', { center });
  els.consentWhere.textContent = t('consent.where');
  els.consentChoice.textContent = t('consent.choice');
  els.screenConsent.querySelector<HTMLAnchorElement>('.consent-read')!.href = `/privacy.html#${getLocale()}`;
  showScreen('consent');
}
