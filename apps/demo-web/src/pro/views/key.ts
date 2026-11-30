import { pt } from '../strings';
import { esc, toast } from '../ui';

/**
 * The recovery key, shown once (after creating a centre, after a recovery,
 * or on request). Continue stays disabled until the physio confirms she has
 * stored it: without it, a forgotten password locks her out.
 */
export function showRecoveryKey(key: string, centerName: string, onContinue: () => void): void {
  const root = document.getElementById('pro-root')!;
  root.innerHTML = `
    <div class="auth auth--single">
      <div class="auth__panel keypanel">
        <span class="keypanel__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v2"/></svg>
        </span>
        <h1>${esc(pt('key.title'))}</h1>
        <p class="lead">${esc(pt('key.lead'))}</p>
        <p class="keypanel__key" dir="ltr">${esc(key)}</p>
        <div class="btn-row">
          <button type="button" class="btn btn--secondary" data-act="copy">${esc(pt('key.copy'))}</button>
          <button type="button" class="btn btn--secondary" data-act="download">${esc(pt('key.download'))}</button>
          <button type="button" class="btn btn--secondary" data-act="print">${esc(pt('key.print'))}</button>
        </div>
        <label class="keypanel__confirm"><input type="checkbox" id="key-ok" /> ${esc(pt('key.confirm'))}</label>
        <button id="key-continue" class="btn btn--primary btn--block" disabled>${esc(pt('key.continue'))}</button>
      </div>
    </div>`;

  const title = pt('key.fileTitle', { center: centerName });
  root.querySelector('[data-act="copy"]')!.addEventListener('click', () => {
    void navigator.clipboard.writeText(key).then(() => toast(pt('key.copied')));
  });
  root.querySelector('[data-act="download"]')!.addEventListener('click', () => {
    const blob = new Blob([`${title}\n\n${key}\n`], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'cle-de-secours.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  root.querySelector('[data-act="print"]')!.addEventListener('click', () => {
    document.getElementById('print-area')!.innerHTML =
      `<div class="sheet-print"><h1>${esc(title)}</h1><p class="sheet-print__name" dir="ltr">${esc(key)}</p><p>${esc(pt('key.lead'))}</p></div>`;
    window.print();
  });
  const ok = root.querySelector<HTMLInputElement>('#key-ok')!;
  const cont = root.querySelector<HTMLButtonElement>('#key-continue')!;
  ok.addEventListener('change', () => (cont.disabled = !ok.checked));
  cont.addEventListener('click', onContinue);
}
