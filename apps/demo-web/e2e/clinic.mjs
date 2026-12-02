import { chromium } from 'playwright-core';
const out = process.argv[2];
const base = (process.argv[3] ?? 'http://localhost:5173').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const browser = await chromium.launch({ channel: 'chrome' });
const errs = [];
const watch = (p, who) => {
  p.on('pageerror', (e) => errs.push(`${who} pageerror: ${e.message}`));
  p.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('401')) errs.push(`${who} console: ${m.text()}`);
  });
};

// ---------- physio, desktop ----------
const proCtx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const pro = await proCtx.newPage();
watch(pro, 'pro');
await pro.goto(`${base}/pro`);
await pro.waitForSelector('#auth-form');
await pro.screenshot({ path: `${out}/p1-login.png` });
await pro.click('[data-go="signup"]');
await pro.fill('input[name=centerName]', 'Centre Kiné Lumière');
await pro.fill('input[name=name]', 'Dr Sarah Haddad');
await pro.fill('input[name=email]', `sarah-${stamp}@example.test`);
await pro.fill('input[name=password]', 'motdepasse-solide');
await pro.check('input[name=acceptTerms]');
await pro.click('#auth-form button[type=submit]');
await pro.waitForSelector('.keypanel__key');
await pro.check('#key-ok');
await pro.click('#key-continue');
await pro.waitForSelector('.kpis');
await pro.screenshot({ path: `${out}/p2-today-empty.png` });

await pro.click('a[href="#/new"]');
await pro.waitForSelector('#newp');
await pro.fill('input[name=firstName]', 'Amina');
await pro.fill('input[name=lastName]', 'Benali');
await pro.fill('input[name=birthYear]', '1956');
await pro.fill('textarea[name=conditionNote]', 'Capsulite rétractile épaule droite, J+21.');
await pro.screenshot({ path: `${out}/p3-new.png` });
await pro.click('#newp button[type=submit]');
await pro.waitForSelector('#prog');
// every weekday a session day, so "today" is always scheduled in the test
for (const b of await pro.$$('.days__btn[aria-pressed="false"]')) await b.click();
await pro.fill('input[name=title]', 'Épaule droite — phase 1');
await pro.fill('textarea[name=notes]', 'Sans douleur. Arrêtez si la douleur augmente.');
for (const i of await pro.$$('input[data-k="targetReps"]')) await i.fill('5');
await pro.screenshot({ path: `${out}/p4-program.png`, fullPage: true });
await pro.click('#prog button[type=submit]');
await pro.waitForSelector('.cal');
const patientUrl = pro.url();

await pro.click('a.tabs__tab[href$="/access"]');
await pro.waitForSelector('#qr-gen');
const [linkResp] = await Promise.all([
  pro.waitForResponse((r) => r.url().includes('/access') && r.request().method() === 'POST'),
  pro.click('#qr-gen'),
]);
const link = await linkResp.json();
await pro.waitForSelector('.qr svg');
const [codeResp] = await Promise.all([
  pro.waitForResponse((r) => r.url().includes('/access') && r.request().method() === 'POST'),
  pro.click('#code-gen'),
]);
const code = await codeResp.json();
await pro.waitForSelector('.code-big');
await pro.screenshot({ path: `${out}/p5-access.png`, fullPage: true });
console.log('link + code issued:', !!link.secret, code.secret);

// ---------- patient, phone, via the QR link ----------
const patCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 });
const pat = await patCtx.newPage();
watch(pat, 'patient');
await pat.goto(`${base}/?mock&dev#join=${link.secret}`);
await pat.waitForSelector('#screen-consent:not([hidden])');
await pat.screenshot({ path: `${out}/m0-consent.png`, fullPage: true });
console.log('consent screen shown first:', await pat.textContent('#consent-lead'));
await pat.click('#btn-consent-accept');
await pat.waitForSelector('#screen-home:not([hidden])');
await pat.waitForTimeout(600);
console.log('patient home:', await pat.textContent('#home-greeting'), '|', await pat.textContent('#home-center'), '|', await pat.textContent('#home-title'));
console.log('hash cleared:', !(await pat.evaluate(() => location.hash)));
await pat.screenshot({ path: `${out}/m1-home.png`, fullPage: true });
await pat.click('#btn-home-start');
for (let i = 0; i < 120 && !(await pat.isVisible('#screen-done')); i++) {
  if (await pat.isVisible('#btn-between-go')) await pat.click('#btn-between-go');
  await pat.waitForTimeout(1000);
}
for (let i = 0; i < 20; i++) {
  const st = await pat.getAttribute('#done-saved', 'data-state');
  if (st === 'sent' || st === 'queued' || st === 'sendFailed') break;
  await pat.waitForTimeout(500);
}
console.log('patient summary badge:', await pat.getAttribute('#done-saved', 'data-state'), '|', await pat.textContent('#done-saved-text'));
await pat.screenshot({ path: `${out}/m2-summary.png` });

// ---------- physio reviews ----------
await pro.goto(`${base}/pro#/today`);
await pro.waitForSelector('.kpis');
await pro.waitForTimeout(400);
console.log('to review KPI:', await pro.textContent('.kpi:nth-child(3) b'), '| today:', await pro.textContent('.kpi:nth-child(2) b'));
await pro.screenshot({ path: `${out}/p6-today.png`, fullPage: true });
await pro.click('#start-review');
await pro.waitForSelector('#review');
await pro.waitForTimeout(1200);
await pro.screenshot({ path: `${out}/p7-review.png`, fullPage: true });
await pro.click('.rate__star:nth-child(4)');
await pro.click('.seg__opt--watch');
await pro.click('.quick__chip >> nth=1');
await pro.fill('textarea[name=noteInternal]', 'Légère compensation du tronc, à revoir lundi.');
await pro.click('#review button[data-next="1"]');
await pro.waitForSelector('.kpis');
await pro.waitForTimeout(400);
console.log('after review, to review KPI:', await pro.textContent('.kpi:nth-child(3) b'));
await pro.goto(patientUrl);
await pro.waitForSelector('.cal');
await pro.waitForTimeout(400);
await pro.screenshot({ path: `${out}/p8-patient.png`, fullPage: true });
await pro.click('a[data-nav="patients"]');
await pro.waitForSelector('.ptable');
await pro.screenshot({ path: `${out}/p9-patients.png` });

// ---------- patient sees the feedback ----------
await pat.goto(`${base}/?mock&dev`);
await pat.waitForSelector('#screen-home:not([hidden])');
await pat.waitForTimeout(600);
console.log('patient feedback:', await pat.isVisible('#home-feedback'), '|', await pat.textContent('#home-feedback-title'), '|', await pat.textContent('#home-feedback-text'));
await pat.screenshot({ path: `${out}/m3-home-feedback.png`, fullPage: true });

// ---------- second phone, with the 6-digit code ----------
const pat2 = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 })).newPage();
watch(pat2, 'patient2');
await pat2.goto(`${base}/`);
await pat2.waitForSelector('#screen-welcome:not([hidden])');
await pat2.screenshot({ path: `${out}/m4-welcome.png`, fullPage: true });
await pat2.fill('#code-input', code.secret);
await pat2.click('#form-code button[type=submit]');
await pat2.waitForSelector('#screen-home:not([hidden])');
console.log('second phone skips consent (already given):', true);
console.log('code login home:', await pat2.textContent('#home-greeting'), '|', await pat2.textContent('#home-title'));

// ---------- the dashboard on the physio's phone ----------
const proM = await (
  await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, storageState: await proCtx.storageState() })
).newPage();
watch(proM, 'pro-mobile');
await proM.goto(`${base}/pro#/today`);
await proM.waitForSelector('.kpis');
await proM.screenshot({ path: `${out}/p10-mobile-today.png`, fullPage: true });

console.log('errors:', errs);
await browser.close();
