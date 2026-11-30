import type { DayStatus } from '../api/types';
import { ApiError } from '../api/client';
import { escapeHtml } from '../app/format';
import { pt, type ProKey } from './strings';

export const esc = escapeHtml;

/**
 * Navigation guard. Views load data asynchronously; if the physio has
 * already moved on, a late response must not paint over the newer screen.
 * route() bumps the counter; a view remembers it and checks before drawing.
 */
let navSeq = 0;
export function nextNav(): number {
  return ++navSeq;
}
export function navId(): number {
  return navSeq;
}
export function stale(id: number): boolean {
  return id !== navSeq;
}

/** Root element where the current view renders. */
export function main(): HTMLElement {
  return document.getElementById('pro-main')!;
}

export function render(html: string): HTMLElement {
  const el = main();
  el.innerHTML = html;
  el.scrollTop = 0;
  window.scrollTo(0, 0);
  return el;
}

export function loading(): void {
  render(`<div class="pro-loading" role="status"><span class="spinner"></span>${esc(pt('common.loading'))}</div>`);
}

export function failure(e: unknown): void {
  render(`<div class="pro-empty"><p>${esc(errorMessage(e))}</p></div>`);
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return pt('common.offline');
    if (e.status === 404) return pt('common.notFound');
    if (e.code === 'invalid' && e.message) return e.message;
  }
  return pt('common.error');
}

let toastTimer = 0;
export function toast(text: string): void {
  const el = document.getElementById('toast')!;
  el.textContent = text;
  el.hidden = false;
  el.classList.remove('is-in');
  void el.offsetWidth;
  el.classList.add('is-in');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), 3200);
}

const STATUS_KEY: Record<DayStatus, ProKey> = {
  done: 'status.done',
  missed: 'status.missed',
  planned: 'status.planned',
  rest: 'status.rest',
  extra: 'status.extra',
};

/** A day-status pill: word + colour, never colour alone. */
export function statusChip(s: DayStatus): string {
  return `<span class="dchip dchip--${s}">${esc(pt(STATUS_KEY[s]))}</span>`;
}

export function qualityChip(q: number | null): string {
  if (q === null) return `<span class="qchip">—</span>`;
  const cls = q >= 75 ? 'is-good' : q >= 50 ? 'is-mid' : 'is-low';
  return `<span class="qchip ${cls}">${q}%</span>`;
}

export function initials(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase() || '?';
}

export function avatar(first: string, last: string): string {
  // A stable soft colour per patient, so the eye finds them in lists.
  let h = 0;
  for (const c of first + last) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `<span class="avatar" style="--h:${h}" aria-hidden="true">${esc(initials(first, last))}</span>`;
}

/** Disables a button while an async action runs; re-enables afterwards. */
export async function busy<T>(button: HTMLButtonElement | null, fn: () => Promise<T>): Promise<T> {
  if (button) button.disabled = true;
  try {
    return await fn();
  } finally {
    if (button) button.disabled = false;
  }
}

export function icon(name: 'today' | 'patients' | 'plus' | 'logout' | 'video' | 'chev' | 'phone' | 'check' | 'settings'): string {
  const paths: Record<typeof name, string> = {
    today: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    patients: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.5c.7-3.3 3.3-5 6.5-5s5.8 1.7 6.5 5"/><path d="M16 5.5a3.2 3.2 0 0 1 0 6.2M18.5 14.6c1.6.7 2.7 2.4 3 4.9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    logout: '<path d="M14 4.5h3.5A2 2 0 0 1 19.5 6.5v11a2 2 0 0 1-2 2H14"/><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15"/>',
    video: '<path d="M15.5 10 20 7.5v9L15.5 14"/><rect x="3.5" y="6" width="12" height="12" rx="2.5"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.6 4.6l1.7 1.7M17.7 17.7l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.6 19.4l1.7-1.7M17.7 6.3l1.7-1.7"/>',
  };
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
}
