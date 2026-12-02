import { chromium } from 'playwright-core';
const base = (process.argv[2] ?? 'http://localhost:5173').replace(/\/$/, '');
const locale = process.argv[3] ?? 'ar';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript((loc) => {
  localStorage.setItem('kine.locale.v1', loc);
  localStorage.setItem('kine.demo.v1', '1');
  localStorage.setItem('kine.profile.v1', JSON.stringify({ name: 'Amina', age: 67, area: 'shoulder', prescriber: 'physio' }));
  // Count what is actually played: recorded clips vs the browser's synthetic voice.
  window.__clips = [];
  window.__tts = [];
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    window.__clips.push(Math.round((this.buffer?.duration ?? 0) * 10) / 10);
    return start.apply(this, a);
  };
  if (window.speechSynthesis) speechSynthesis.speak = (u) => window.__tts.push(u.text);
}, locale);

await page.goto(`${base}/?mock`);
await page.waitForSelector('#screen-home:not([hidden])');
// Wait for the clips of this language to be downloaded and decoded.
await page.waitForFunction(() => performance.getEntriesByType('resource').filter((r) => r.name.includes('/voice/') && r.name.endsWith('.mp3')).length >= 50, null, { timeout: 30000 });
const fetched = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.name.includes('/voice/') && r.name.endsWith('.mp3')).map((r) => r.name.split('/voice/')[1]));
console.log(`${locale}: clips fetched:`, fetched.length, '| all this language:', fetched.every((f) => f.startsWith(`${locale}/`)));

await page.click('#btn-home-start');
for (let i = 0; i < 120 && !(await page.isVisible('#screen-done')); i++) {
  if (await page.isVisible('#btn-between-go')) await page.click('#btn-between-go');
  await page.waitForTimeout(1000);
}
await page.waitForTimeout(2500);
const played = await page.evaluate(() => ({ clips: window.__clips, tts: window.__tts }));
console.log(`${locale}: recorded clips played during the session:`, played.clips.length, '| durations (s):', played.clips.slice(0, 12).join(', '), '…');
console.log(`${locale}: browser synthetic voice used:`, played.tts.length, played.tts.slice(0, 5));
console.log('errors:', errs);
await browser.close();
