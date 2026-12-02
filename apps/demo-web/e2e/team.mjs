import { chromium } from 'playwright-core';
import fs from 'node:fs';
const out = process.argv[2];
const base = (process.argv[3] ?? 'http://localhost:5173').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const ownerEmail = `owner-${stamp}@example.test`;
const browser = await chromium.launch({ channel: 'chrome' });
const errs = [];
const watch = (p, who) => {
  p.on('pageerror', (e) => errs.push(`${who} pageerror: ${e.message}`));
  p.on('console', (m) => {
    if (m.type() === 'error' && !/40[13]/.test(m.text())) errs.push(`${who} console: ${m.text()}`);
  });
};

const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
const pro = await ctx.newPage();
watch(pro, 'owner');
await pro.goto(`${base}/pro`);
await pro.click('[data-go="signup"]');
await pro.fill('input[name=centerName]', 'Cabinet Test Équipe');
await pro.fill('input[name=name]', 'Dr Leïla Mansour');
await pro.fill('input[name=email]', ownerEmail);
await pro.fill('input[name=password]', 'motdepasse-solide');
await pro.check('input[name=acceptTerms]');
await pro.click('#auth-form button[type=submit]');
await pro.waitForSelector('.keypanel__key');
const key = (await pro.textContent('.keypanel__key')).trim();
console.log('recovery key shown:', key, '| continue disabled before ticking:', await pro.isDisabled('#key-continue'));
await pro.screenshot({ path: `${out}/t1-key.png` });
await pro.check('#key-ok');
await pro.click('#key-continue');
await pro.waitForSelector('.kpis');

// settings: add a colleague
await pro.click('a[data-nav="settings"]');
try {
  await pro.waitForSelector('#add', { timeout: 8000 });
} catch (e) {
  await pro.screenshot({ path: `${out}/fail-settings.png` });
  console.log('FAIL url:', pro.url(), '| main:', (await pro.textContent('#pro-main')).replace(/\s+/g, ' ').slice(0, 200), '| errors:', errs);
  process.exit(1);
}
await pro.fill('#add input[name=name]', 'Yassine Karimi');
const colleagueEmail = `yassine-${stamp}@example.test`;
await pro.fill('#add input[name=email]', colleagueEmail);
const temp = await pro.inputValue('#add input[name=password]');
await pro.click('#add button[type=submit]');
await pro.waitForSelector('.team__row:nth-child(2)');
await pro.screenshot({ path: `${out}/t2-settings.png`, fullPage: true });
console.log('team rows:', await pro.locator('.team__row').count(), '| temp password length:', temp.length);

// a patient to export and erase
await pro.goto(`${base}/pro#/new`);
await pro.waitForSelector('#newp');
await pro.fill('input[name=firstName]', 'Karim');
await pro.fill('input[name=lastName]', 'Test');
await pro.click('#newp button[type=submit]');
await pro.waitForSelector('#prog');
await pro.click('#prog button[type=submit]');
await pro.waitForSelector('.cal');
await pro.click('a.tabs__tab[href$="/info"]');
await pro.waitForSelector('#p-export');
const [download] = await Promise.all([pro.waitForEvent('download'), pro.click('#p-export')]);
const file = `${out}/export.json`;
await download.saveAs(file);
const exported = JSON.parse(fs.readFileSync(file, 'utf8'));
console.log('export:', download.suggestedFilename(), '| patient:', exported.patient.firstName, '| programmes:', exported.programs.length);
await pro.screenshot({ path: `${out}/t3-danger.png`, fullPage: true });
await pro.fill('#p-erase-name', 'Kar');
console.log('erase disabled on partial name:', await pro.isDisabled('#p-erase'));
await pro.fill('#p-erase-name', 'karim');
await pro.click('#p-erase');
await pro.waitForSelector('.ptools');
console.log('after erase, patients listed:', await pro.locator('.prow').count());

// colleague: first sign-in forces a new password
const col = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
watch(col, 'colleague');
await col.goto(`${base}/pro`);
await col.fill('input[name=email]', colleagueEmail);
await col.fill('input[name=password]', temp);
await col.click('#auth-form button[type=submit]');
await col.waitForSelector('#pw-form');
await col.screenshot({ path: `${out}/t4-forced.png` });
await col.fill('input[name=currentPassword]', temp);
await col.fill('input[name=newPassword]', 'yassine-perso-2026');
await col.click('#pw-form button[type=submit]');
await col.waitForSelector('.kpis');
await col.click('a[data-nav="settings"]');
await col.waitForSelector('.team');
console.log('colleague sees add-colleague form:', await col.isVisible('#add'), '| remove buttons:', await col.locator('[data-remove]').count());

// owner forgets the password: recovery with the key
await pro.click('#pro-logout');
await pro.waitForSelector('#auth-form');
await pro.click('[data-go="recover"]');
await pro.fill('input[name=email]', ownerEmail);
await pro.fill('input[name=recoveryKey]', key.toLowerCase());
await pro.fill('input[name=newPassword]', 'nouveau-motdepasse-2026');
await pro.screenshot({ path: `${out}/t5-recover.png` });
await pro.click('#auth-form button[type=submit]');
await pro.waitForSelector('.keypanel__key');
const key2 = (await pro.textContent('.keypanel__key')).trim();
console.log('recovered; new key differs:', key2 !== key);
await pro.check('#key-ok');
await pro.click('#key-continue');
await pro.waitForSelector('.pro-head');
console.log('owner back in the dashboard at', pro.url().split('#')[1]);

// phone layout of settings
const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, storageState: await ctx.storageState() })).newPage();
watch(m, 'mobile');
await m.goto(`${base}/pro#/settings`);
await m.waitForSelector('.team');
await m.screenshot({ path: `${out}/t6-mobile-settings.png` });

console.log('errors:', errs);
await browser.close();
