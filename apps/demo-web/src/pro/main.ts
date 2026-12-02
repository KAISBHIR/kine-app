import '@fontsource-variable/inter';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/noto-sans-arabic/400.css';
import '@fontsource/noto-sans-arabic/600.css';
import '@fontsource/noto-sans-arabic/700.css';
import '@fontsource/noto-sans-arabic/800.css';
import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/components.css';
import '../styles/screens.css';
import '../styles/pro.css';

import type { Locale } from '@kine/shared';
import type { StaffMeDto } from '../api/types';
import { ApiError, get, post } from '../api/client';
import { getLocale, loadStoredLocale, setLocale } from '../i18n';
import { currentStaff, registerShell, setStaff, staff } from './app';
import { pt } from './strings';
import { esc, failure, icon, nextNav } from './ui';
import { installErrorReporting, reportError } from '../api/errors';
import { APP_VERSION } from '../version';

installErrorReporting('pro', APP_VERSION);
import { enter, showAuth } from './views/auth';
import { showSettings } from './views/settings';
import { showToday } from './views/today';
import { showPatients } from './views/patients';
import { showNewPatient } from './views/newPatient';
import { showPatient } from './views/patient';
import { showSession } from './views/session';

/**
 * The physiotherapist's dashboard: patients, their schedules, and the daily
 * review of every home session. Hash-routed single page:
 *   #/today · #/patients · #/new · #/patients/:id[/program|/access|/info] · #/sessions/:id
 */

async function route(): Promise<void> {
  if (!currentStaff()) return;
  nextNav();
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  markNav(parts[0] ?? 'today');
  const [a, b, c] = parts;
  try {
    if (a === 'patients' && b) return await showPatient(b, (c as 'program' | 'access' | 'info' | undefined) ?? 'follow');
    if (a === 'patients') return await showPatients();
    if (a === 'new') return showNewPatient();
    if (a === 'sessions' && b) return await showSession(b);
    if (a === 'settings') return await showSettings();
    return await showToday();
  } catch (e) {
    // A page that fails to draw stays a page error — never a sign-out.
    console.error('[pro] view failed', e);
    failure(e);
    reportError(e);
  }
}

function markNav(section: string): void {
  const key = section === 'sessions' ? 'today' : section === 'new' ? 'patients' : section;
  for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-nav]')) {
    if (a.dataset.nav === key) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

function shell(): void {
  const root = document.getElementById('pro-root')!;
  const navLink = (key: 'today' | 'patients', ico: 'today' | 'patients') =>
    `<a class="side__link" href="#/${key}" data-nav="${key}">${icon(ico)}<span>${esc(pt(`nav.${key}`))}</span>` +
    (key === 'today' ? `<span class="side__badge" data-badge hidden>0</span>` : '') +
    `</a>`;
  root.innerHTML = `
    <div class="pro-shell">
      <aside class="side">
        <div class="side__brand">
          <svg class="side__logo" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="currentColor"/><circle cx="11.5" cy="9" r="2.6" fill="#fff"/><path d="M11.5 13v8h7.5l5-4.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <div class="side__names">
            <span class="side__center">${esc(staff().center.name)}</span>
            <span class="side__product">${esc(pt('brand'))}</span>
          </div>
        </div>
        <nav class="side__nav" aria-label="Navigation">
          ${navLink('today', 'today')}
          ${navLink('patients', 'patients')}
          <a class="side__link side__link--new" href="#/new" data-nav="new">${icon('plus')}<span>${esc(pt('nav.new'))}</span></a>
          <a class="side__link side__link--settings" href="#/settings" data-nav="settings">${icon('settings')}<span>${esc(pt('nav.settings'))}</span></a>
        </nav>
        <div class="side__foot">
          <div class="langswitch" role="group" aria-label="Langue / Language">
            ${(['fr', 'ar', 'en'] as const)
              .map((l) => `<button class="langswitch__btn" data-lang="${l}" aria-pressed="${getLocale() === l}">${l === 'ar' ? 'ع' : l.toUpperCase()}</button>`)
              .join('')}
          </div>
          <button id="pro-theme" class="iconbtn" aria-label="Thème">
            <svg class="iconbtn__moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/></svg>
            <svg class="iconbtn__sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>
          </button>
          <button id="pro-logout" class="iconbtn" aria-label="${esc(pt('nav.logout'))}" title="${esc(pt('nav.logout'))}">${icon('logout')}</button>
        </div>
        <p class="side__user">${esc(staff().staff.name)} · <a href="/" class="side__app">${esc(pt('nav.patientApp'))}</a></p>
      </aside>
      <main id="pro-main" class="pro-main" tabindex="-1"></main>
    </div>`;

  for (const b of root.querySelectorAll<HTMLButtonElement>('.langswitch__btn')) {
    b.addEventListener('click', () => {
      setLocale(b.dataset.lang as Locale);
      shell();
      void route();
    });
  }
  document.getElementById('pro-theme')!.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // private mode
    }
  });
  document.getElementById('pro-logout')!.addEventListener('click', () => {
    void post('/staff/logout').finally(() => {
      setStaff(null);
      void boot();
    });
  });
}

const THEME_KEY = 'kine.theme.v1';
function applyTheme(theme: 'light' | 'dark'): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0f1518' : '#f3f6f7');
}

/** After the centre name changes: same page, new header. */
function refreshShell(dto: StaffMeDto): void {
  setStaff(dto);
  shell();
  markNav(location.hash.replace(/^#\/?/, '').split('/')[0] ?? 'today');
}

async function signedIn(dto: StaffMeDto): Promise<void> {
  setStaff(dto);
  shell();
  if (!location.hash || location.hash === '#') location.hash = '#/today';
  await route();
}

async function boot(): Promise<void> {
  try {
    applyTheme(localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light');
  } catch {
    applyTheme('light');
  }
  setLocale(loadStoredLocale() ?? 'fr');
  let dto: StaffMeDto;
  try {
    dto = await get<StaffMeDto>('/staff/me');
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) showAuth('login');
    else showAuth('login', e);
    return;
  }
  await enter(dto);
}

registerShell({ route, signedIn, refreshShell });
window.addEventListener('hashchange', () => void route());
void boot();
