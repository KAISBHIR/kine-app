import { chromium } from 'playwright-core';
const base = (process.argv[2] ?? 'http://localhost:4173').replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
await ctx.addInitScript(() => {
  window.__violations = [];
  document.addEventListener('securitypolicyviolation', (e) =>
    window.__violations.push(`${e.violatedDirective} ← ${e.blockedURI || e.sourceFile}`),
  );
  localStorage.setItem('kine.demo.v1', '1');
  localStorage.setItem('kine.profile.v1', JSON.stringify({ name: 'Amina', area: 'shoulder', prescriber: 'physio' }));
});
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => logs.push(m.text()));
page.on('pageerror', (e) => logs.push('pageerror ' + e.message));
const res = await page.goto(`${base}/`);
const csp = res.headers()['content-security-policy'] ?? '';
console.log('CSP header present:', csp.startsWith("default-src 'self'"));
await page.waitForSelector('#screen-home:not([hidden])');
await page.click('#btn-home-start');
await page.waitForTimeout(12000);
console.log('pose engine running under CSP:', logs.some((l) => l.includes('Graph successfully started')));
// The video upload host must be reachable (a CSP block would throw before any network).
const upload = await page.evaluate(async () => {
  try {
    await fetch('https://vercel.com/api/blob/?pathname=x', { method: 'OPTIONS' });
    return 'reachable';
  } catch (e) {
    return `fetch error: ${e.message}`;
  }
});
console.log('upload host:', upload);
const patientViolations = await page.evaluate(() => window.__violations);
// Dashboard too.
const pro = await ctx.newPage();
pro.on('pageerror', (e) => logs.push('pro pageerror ' + e.message));
await pro.goto(`${base}/pro`);
await pro.waitForSelector('#auth-form');
const proViolations = await pro.evaluate(() => window.__violations);
// Legal pages.
const legal = await ctx.newPage();
await legal.goto(`${base}/privacy.html#ar`);
const arVisible = await legal.isVisible('#ar h1');
const frHidden = !(await legal.isVisible('#fr h1'));
console.log('privacy page in Arabic only:', arVisible && frHidden);
console.log('violations (patient):', patientViolations);
console.log('violations (pro):', proViolations);
console.log('page errors:', logs.filter((l) => l.includes('pageerror')));
await browser.close();
