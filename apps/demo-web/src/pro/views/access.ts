import qrcode from 'qrcode-generator';
import type { AccessIssued, PatientDetailDto } from '../../api/types';
import { del, post, put } from '../../api/client';
import { formatDate } from '../../app/format';
import { staff } from '../main';
import { pt } from '../strings';
import { busy, errorMessage, esc, toast } from '../ui';

/**
 * Three ways in, side by side. Secrets are shown once, right after creation:
 * the server keeps only their hash, so a lost QR code is replaced, never
 * "looked up".
 */
/** Once any access exists, the "no access yet" banner above the tabs is stale. */
function accessGiven(): void {
  document.querySelector('.setup-step[href$="/access"]')?.remove();
  const steps = document.querySelector('.setup-steps');
  if (steps && !steps.children.length) steps.remove();
}

export function renderAccess(box: HTMLElement, d: PatientDetailDto): void {
  const a = d.access;
  const until = (iso: string) => pt('access.active', { date: formatDate(iso, { weekday: undefined }) });

  box.innerHTML = `
    <p class="pro-note">${esc(pt('access.lead'))}</p>
    <div class="access">
      <section class="card access__card">
        <h2 class="card__title">${esc(pt('access.qrTitle'))}</h2>
        <p class="access__text">${esc(pt('access.qrText'))}</p>
        ${a.link ? `<p class="access__state">${esc(until(a.link.expiresAt))}</p>` : ''}
        <div id="qr-out"></div>
        <button id="qr-gen" class="btn btn--primary btn--block">${esc(pt(a.link ? 'access.qrRegen' : 'access.qrGen'))}</button>
      </section>

      <section class="card access__card">
        <h2 class="card__title">${esc(pt('access.codeTitle'))}</h2>
        <p class="access__text">${esc(pt('access.codeText'))}</p>
        ${a.code ? `<p class="access__state">${esc(until(a.code.expiresAt))}</p>` : ''}
        <div id="code-out"></div>
        <button id="code-gen" class="btn btn--secondary btn--block">${esc(pt(a.code ? 'access.codeRegen' : 'access.codeGen'))}</button>
      </section>

      <section class="card access__card">
        <h2 class="card__title">${esc(pt('access.emailTitle'))}</h2>
        <p class="access__text">${esc(pt('access.emailText'))}</p>
        ${a.email && d.patient.email ? `<p class="access__state">${esc(pt('access.emailConfigured', { email: d.patient.email }))}</p>` : ''}
        <form id="cred" class="form">
          <label class="field"><span class="field__label">${esc(pt('access.email'))}</span>
            <input class="input" name="email" type="email" required value="${esc(d.patient.email ?? '')}" autocomplete="off" /></label>
          <label class="field"><span class="field__label">${esc(pt('access.password'))}</span>
            <span class="pw">
              <input class="input" name="password" type="text" required minlength="6" autocomplete="off" spellcheck="false" />
              <button type="button" id="pw-gen" class="btn btn--secondary">${esc(pt('access.generate'))}</button>
            </span></label>
          <button class="btn btn--secondary btn--block" type="submit">${esc(pt('access.saveEmail'))}</button>
        </form>
      </section>
    </div>
    <button id="revoke" class="link link--danger">${esc(pt('access.revoke'))}</button>`;

  let lastLink: string | null = null;
  let lastCode: string | null = null;
  const patientName = `${d.patient.firstName} ${d.patient.lastName}`.trim();

  const qrBtn = box.querySelector<HTMLButtonElement>('#qr-gen')!;
  qrBtn.addEventListener('click', () =>
    void busy(qrBtn, async () => {
      try {
        const issued = await post<AccessIssued>(`/pro/patients/${d.patient.id}/access`, { kind: 'link' });
        lastLink = `${location.origin}/#join=${issued.secret}`;
        const qr = qrcode(0, 'M');
        qr.addData(lastLink);
        qr.make();
        const out = box.querySelector<HTMLElement>('#qr-out')!;
        out.innerHTML = `
          <div class="qr">${qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true })}</div>
          <p class="access__state">${esc(until(issued.expiresAt))} · ${esc(pt('access.shownOnce'))}</p>
          <div class="btn-row">
            <button type="button" class="btn btn--secondary" data-act="copy">${esc(pt('access.copy'))}</button>
            <button type="button" class="btn btn--secondary" data-act="share">${esc(pt('access.share'))}</button>
            <button type="button" class="btn btn--secondary" data-act="print">${esc(pt('access.print'))}</button>
          </div>`;
        out.querySelector('[data-act="copy"]')!.addEventListener('click', () => {
          void navigator.clipboard.writeText(lastLink!).then(() => toast(pt('access.copied')));
        });
        out.querySelector('[data-act="share"]')!.addEventListener('click', () => {
          const text = `${pt('access.shareText', { center: staff().center.name })}\n${lastLink}`;
          if (navigator.share) void navigator.share({ text }).catch(() => undefined);
          else void navigator.clipboard.writeText(text).then(() => toast(pt('access.copied')));
        });
        out.querySelector('[data-act="print"]')!.addEventListener('click', () =>
          printSheet(patientName, qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }), lastCode),
        );
        qrBtn.textContent = pt('access.qrRegen');
        accessGiven();
      } catch (e) {
        toast(errorMessage(e));
      }
    }),
  );

  const codeBtn = box.querySelector<HTMLButtonElement>('#code-gen')!;
  codeBtn.addEventListener('click', () =>
    void busy(codeBtn, async () => {
      try {
        const issued = await post<AccessIssued>(`/pro/patients/${d.patient.id}/access`, { kind: 'code' });
        lastCode = `${issued.secret.slice(0, 3)} ${issued.secret.slice(3)}`;
        box.querySelector<HTMLElement>('#code-out')!.innerHTML = `
          <p class="code-big" dir="ltr">${esc(lastCode)}</p>
          <p class="access__state">${esc(until(issued.expiresAt))} · ${esc(pt('access.shownOnce'))}</p>`;
        codeBtn.textContent = pt('access.codeRegen');
        accessGiven();
      } catch (e) {
        toast(errorMessage(e));
      }
    }),
  );

  const form = box.querySelector<HTMLFormElement>('#cred')!;
  box.querySelector('#pw-gen')!.addEventListener('click', () => {
    form.querySelector<HTMLInputElement>('input[name="password"]')!.value = readablePassword();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    void busy(form.querySelector('button[type="submit"]'), async () => {
      try {
        await put(`/pro/patients/${d.patient.id}/credentials`, { email: v.email, password: v.password });
        toast(pt('access.emailSet'));
        accessGiven();
      } catch (err) {
        toast(errorMessage(err));
      }
    });
  });

  box.querySelector('#revoke')!.addEventListener('click', () => {
    if (!confirm(pt('access.revokeConfirm'))) return;
    void del(`/pro/patients/${d.patient.id}/access`)
      .then(() => {
        toast(pt('access.revoked'));
        box.querySelector('#qr-out')!.innerHTML = '';
        box.querySelector('#code-out')!.innerHTML = '';
        for (const s of box.querySelectorAll('.access__state')) s.remove();
      })
      .catch((err) => toast(errorMessage(err)));
  });
}

/** Easy to read out and type: syllables and two digits, no 0/O or 1/l confusions. */
export function readablePassword(minLength = 8): string {
  const syll = ['ba', 'ce', 'di', 'fo', 'gu', 'ka', 'le', 'mi', 'no', 'pa', 're', 'si', 'tu', 'va', 'zo'];
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let word = '';
  for (let i = 0; word.length < minLength - 2; i++) word += syll[bytes[i]! % syll.length];
  return `${word}${20 + (bytes[11]! % 79)}`;
}

/** A one-page sheet the physio hands over: QR, steps, and the code if one was just made. */
function printSheet(patientName: string, qrSvg: string, code: string | null): void {
  const area = document.getElementById('print-area')!;
  area.innerHTML = `
    <div class="sheet-print">
      <p class="sheet-print__center">${esc(staff().center.name)}</p>
      <h1>${esc(pt('access.printTitle'))}</h1>
      <p class="sheet-print__name">${esc(patientName)}</p>
      <div class="sheet-print__qr">${qrSvg}</div>
      <ol>
        <li>${esc(pt('access.printStep1'))}</li>
        <li>${esc(pt('access.printStep2'))}</li>
        <li>${esc(pt('access.printStep3'))}</li>
      </ol>
      ${code ? `<p>${esc(pt('access.printCode'))} <b dir="ltr">${esc(code)}</b></p>` : ''}
    </div>`;
  window.print();
}
