import { chromium } from 'playwright-core';
const base = (process.argv[2] ?? 'http://localhost:4173').replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
await ctx.addInitScript(() => {
  localStorage.setItem('kine.demo.v1', '1');
  localStorage.setItem('kine.profile.v1', JSON.stringify({ name: 'Amina', area: 'shoulder', prescriber: 'physio' }));
});
const page = await ctx.newPage();
let logs = [];
page.on('console', (m) => logs.push(m.text()));
page.on('pageerror', (e) => logs.push('pageerror ' + e.message));

// 1. Online: the service worker installs and takes control.
await page.goto(`${base}/`);
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await page.waitForSelector('#screen-home:not([hidden])');
console.log('service worker controls the page:', await page.evaluate(() => !!navigator.serviceWorker.controller));

// 2. One online session: models, engine and voice get cached.
await page.click('#btn-home-start');
await page.waitForTimeout(12000);
console.log('online: pose engine started:', logs.some((l) => l.includes('Graph successfully started')));
await page.click('#btn-stop');
await page.waitForTimeout(1500);
const cached = await page.evaluate(async () => {
  const c = await caches.open('kine-v1');
  const keys = (await c.keys()).map((r) => new URL(r.url).pathname);
  return {
    total: keys.length,
    model: keys.some((k) => k.startsWith('/models/')),
    engine: keys.some((k) => k.startsWith('/mediapipe/')),
    voice: keys.filter((k) => k.startsWith('/voice/')).length,
    api: keys.filter((k) => k.startsWith('/api/')).length,
  };
});
console.log('cached after one session:', cached);

// 3. Offline: reload and start again.
await ctx.setOffline(true);
logs = [];
const failed = [];
page.on('requestfailed', (r) => failed.push(`${r.method()} ${r.url().replace(/^https?:\/\/[^/]+/, '')} ${r.failure()?.errorText}`));
await page.reload();
await page.waitForSelector('#screen-home:not([hidden])', { timeout: 15000 });
console.log('offline: home screen opens:', await page.isVisible('#btn-home-start'));
const t0 = Date.now();
await page.click('#btn-home-start');
for (let i = 0; i < 60 && !logs.some((l) => l.includes('Graph successfully started')); i++) await page.waitForTimeout(500);
console.log('offline: seconds to start the pose engine:', ((Date.now() - t0) / 1000).toFixed(1));
console.log('offline: pose engine started:', logs.some((l) => l.includes('Graph successfully started')));
console.log('offline: status:', await page.textContent('#status-text'));
console.log('errors:', logs.filter((l) => l.startsWith('pageerror')));
console.log('failed requests offline:', failed);
console.log('console tail:', logs.slice(-6));
await browser.close();
