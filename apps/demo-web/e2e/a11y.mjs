import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const AXE = require.resolve('axe-core/axe.min.js');
const base = 'http://localhost:5173';
const api = 'http://localhost:8787/api';
const theme = process.argv[2] ?? 'light';
const locale = process.argv[3] ?? 'fr';
const stamp = Date.now().toString(36);

const call = async (path, body, cookie) => {
  const res = await fetch(`${api}${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Kine': '1', Cookie: cookie ?? '' }, body: body ? JSON.stringify(body) : undefined });
  return { res, json: await res.json().catch(() => null) };
};
const put = async (path, body, cookie) => fetch(`${api}${path}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Kine': '1', Cookie: cookie }, body: JSON.stringify(body) });

// A centre with one patient who did one session (so every screen has content).
const s = await call('/staff/signup', { centerName: 'Centre Audit', name: 'Dr Audit', email: `audit-${stamp}@example.test`, password: 'motdepasse-solide', acceptTerms: true });
const staffCookie = s.res.headers.getSetCookie()[0].split(';')[0];
const p = await call('/pro/patients', { firstName: 'Amina', lastName: 'Benali', birthYear: 1956 }, staffCookie);
const today = new Date().toISOString().slice(0, 10);
await put(`/pro/patients/${p.json.id}/program`, { startDate: today, daysOfWeek: [0, 1, 2, 3, 4, 5, 6], items: [{ exerciseId: 'seated_shoulder_abduction', targetReps: 5, sets: 1 }] }, staffCookie);
const link = (await call(`/pro/patients/${p.json.id}/access`, { kind: 'link' }, staffCookie)).json.secret;

const browser = await chromium.launch({ channel: 'chrome' });
const results = [];
async function audit(page, name) {
  await page.addScriptTag({ path: AXE });
  const r = await page.evaluate(async () =>
    // eslint-disable-next-line no-undef
    (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      n: v.nodes.length,
      sample: v.nodes[0]?.target?.join(' ') ?? '',
      summary: v.nodes[0]?.failureSummary?.split('\n')[1]?.trim() ?? '',
    })),
  );
  results.push({ name, r });
}

// ---- patient app ----
const pctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await pctx.addInitScript(([th, loc]) => { localStorage.setItem('kine.theme.v1', th); localStorage.setItem('kine.locale.v1', loc); }, [theme, locale]);
const pat = await pctx.newPage();
await pat.goto(`${base}/`);
await pat.waitForSelector('#screen-welcome:not([hidden])');
await audit(pat, 'patient: welcome');
await pat.goto(`${base}/?mock&dev#join=${link}`);
await pat.waitForSelector('#screen-consent:not([hidden])');
await audit(pat, 'patient: consent');
await pat.click('#btn-consent-accept');
await pat.waitForSelector('#screen-home:not([hidden])');
await pat.waitForTimeout(500);
await audit(pat, 'patient: home');
await pat.click('#btn-home-start');
await pat.waitForTimeout(3000);
await audit(pat, 'patient: camera');
for (let i = 0; i < 90 && !(await pat.isVisible('#screen-done')); i++) await pat.waitForTimeout(1000);
await pat.waitForTimeout(2500);
await audit(pat, 'patient: summary');
await pat.click('#btn-share');
await pat.waitForTimeout(400);
await audit(pat, 'patient: share sheet');
await pat.click('#btn-share-close');
await pat.click('#btn-history');
await pat.waitForSelector('.hcard');
await audit(pat, 'patient: history');

// ---- dashboard ----
const dctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await dctx.addInitScript(([th, loc]) => { localStorage.setItem('kine.theme.v1', th); localStorage.setItem('kine.locale.v1', loc); }, [theme, locale]);
const login = await dctx.newPage();
await login.goto(`${base}/pro`);
await login.waitForSelector('#auth-form');
await audit(login, 'pro: sign-in');
await login.click('[data-go="signup"]');
await audit(login, 'pro: create centre');
const [name, value] = staffCookie.split('=');
await dctx.addCookies([{ name, value, url: base }]);
const pro = await dctx.newPage();
for (const [hash, label, sel] of [
  ['#/today', 'pro: today', '.kpis'],
  ['#/patients', 'pro: patients', '.ptable'],
  [`#/patients/${p.json.id}`, 'pro: patient follow-up', '.cal'],
  [`#/patients/${p.json.id}/program`, 'pro: programme editor', '#prog'],
  [`#/patients/${p.json.id}/access`, 'pro: access', '#qr-gen'],
  [`#/patients/${p.json.id}/info`, 'pro: patient file', '#pinfo'],
  ['#/settings', 'pro: settings', '.team'],
]) {
  await pro.goto(`${base}/pro${hash}`);
  await pro.waitForSelector(sel);
  await pro.waitForTimeout(300);
  await audit(pro, label);
}
await pro.goto(`${base}/pro#/today`);
await pro.waitForSelector('.kpis');
const sid = await pro.getAttribute('.ritem', 'href');
if (sid) {
  await pro.goto(`${base}/pro${sid}`);
  await pro.waitForSelector('#review');
  await pro.waitForTimeout(800);
  await audit(pro, 'pro: session review');
}

await browser.close();
let total = 0;
for (const { name, r } of results) {
  total += r.length;
  console.log(`${r.length ? '✗' : '✓'} ${name}${r.length ? '' : ' — no violations'}`);
  for (const v of r) console.log(`    ${v.impact} ${v.id} ×${v.n}  ${v.sample}  — ${v.summary}`);
}
console.log(`\n${theme}/${locale}: ${total} violation type(s) across ${results.length} screens`);
