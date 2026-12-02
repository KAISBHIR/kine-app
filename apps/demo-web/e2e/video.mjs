import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://localhost:5173';
const apiBase = process.argv[3] ?? 'http://localhost:8787';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const log = [];
page.on('pageerror', (e) => log.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') log.push('console ' + m.text()); });

// A physio, a patient with a programme, and a link — through the API.
const call = async (path, body, cookie, method) => {
  const res = await fetch(`${apiBase}/api${path}`, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Kine': '1', Cookie: cookie ?? '' }, body: body ? JSON.stringify(body) : undefined });
  return { res, json: await res.json().catch(() => null) };
};
const s = await call('/staff/signup', { centerName: 'Video test', name: 'Dr Video', email: `vid-${Date.now()}@example.test`, password: 'motdepasse-solide' });
const cookie = s.res.headers.getSetCookie()[0].split(';')[0];
const p = await call('/pro/patients', { firstName: 'Video' }, cookie);
const l = await call(`/pro/patients/${p.json.id}/access`, { kind: 'link' }, cookie);

await page.goto(`${base}/?mock&dev#join=${l.json.secret}`);
await page.waitForSelector('#screen-home:not([hidden])');

// Drive the real outbox: a saved session with a consented "video".
const result = await page.evaluate(async () => {
  const { buildRecord, newSessionId } = await import('/src/store/record.ts');
  const { sessionStore } = await import('/src/store/db.ts');
  const { enqueue, flushOutbox, onSendState } = await import('/src/patient/sync.ts');
  const video = new Blob([new Uint8Array(200_000).fill(7)], { type: 'video/webm' });
  const rec = buildRecord({
    id: newSessionId(), startedAt: new Date(), endedAt: new Date(), locale: 'fr', appVersion: 'videotest',
    exercises: [{ exerciseId: 'seated_shoulder_abduction', exerciseVersion: 1, clinicalStatus: 'draft', targetReps: 5,
      summary: { exerciseId: 'seated_shoulder_abduction', exerciseVersion: 1, reps: 5, partialReps: 0, quality: 80, bestPeakDeg: 92, meanPeakDeg: 90, durationMs: 20000, cues: {}, trackingQuality: 1, rejectedReps: 0, perSide: { left: { reps: 5, bestPeakDeg: 92 } }, repLog: [] } }],
    frames: [], segments: [], aspect: 4 / 3,
    video: { consent: true, mimeType: 'video/webm', sizeBytes: video.size },
  });
  await sessionStore.save(rec, video);
  const states = [];
  onSendState((id, st) => { if (id === rec.id) states.push(st); });
  await enqueue(rec.id, new Date().toISOString().slice(0, 10), null);
  await flushOutbox();
  return { id: rec.id, states, left: (await sessionStore.outboxList()).length };
});
console.log('outbox states:', result.states.join(' → '), '| items left:', result.left);

const v = await call(`/pro/sessions/${result.id}/video`, null, cookie);
console.log('physio video link:', v.res.status, v.json?.url ? v.json.url.slice(0, 60) + '…' : v.json);
if (v.json?.url) {
  const file = await fetch(v.json.url);
  const buf = new Uint8Array(await file.arrayBuffer());
  console.log('download:', file.status, buf.length, 'bytes, content ok:', buf.every((b) => b === 7));
  const anon = await fetch(v.json.url.split('?')[0]);
  console.log('same file without the signature:', anon.status);
}
console.log('errors:', log);
await browser.close();
