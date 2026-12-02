/**
 * End-to-end API check of the clinic loop. Creates its own centre, so it can
 * run against any environment:
 *
 *   node server/smoke.mjs http://localhost:8787
 *   node server/smoke.mjs https://kine-rehab-demo.vercel.app
 */
const base = (process.argv[2] ?? 'http://localhost:8787').replace(/\/$/, '');
let failures = 0;

class Client {
  cookies = new Map();
  async call(method, path, body, { header = true } = {}) {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(header ? { 'X-Kine': '1' } : {}),
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }
}

function check(label, ok, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${label}${!ok && detail ? ` — ${JSON.stringify(detail)}` : ''}`);
  if (!ok) failures++;
}

const today = new Date().toISOString().slice(0, 10);
const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
const stamp = Date.now().toString(36);

const physio = new Client();
const other = new Client();
const patient = new Client();
const patient2 = new Client();

let r = await physio.call('POST', '/staff/signup', {
  centerName: 'Centre Test',
  name: 'Dr Test',
  email: `owner-${stamp}@example.test`,
  password: 'motdepasse-solide',
  acceptTerms: true,
});
check('physio creates a centre', r.status === 200 && r.json?.center?.name === 'Centre Test', r);

r = await physio.call('POST', '/staff/signup', { centerName: 'Centre Bis', name: 'Dr Bis', email: `owner-${stamp}@example.test`, password: 'abcdefgh', acceptTerms: true });
check('same email cannot sign up twice', r.status === 409, r);

r = await new Client().call('POST', '/staff/signup', { centerName: 'Sans CGU', name: 'Dr X', email: `noterms-${stamp}@example.test`, password: 'motdepasse-solide' });
check('a centre cannot be created without accepting the terms', r.status === 400 && r.json?.error === 'terms_required', r);

r = await physio.call('POST', '/pro/patients', { firstName: 'Amina', lastName: 'B.', birthYear: 1958 }, { header: false });
check('mutation without the app header is refused (CSRF)', r.status === 403, r);

r = await physio.call('POST', '/pro/patients', { firstName: 'Amina', lastName: 'B.', birthYear: 1958, conditionNote: 'Capsulite droite' });
const patientId = r.json?.id;
check('physio adds a patient', r.status === 200 && !!patientId, r);

r = await physio.call('PUT', `/pro/patients/${patientId}/program`, {
  title: 'Épaule — phase 1',
  startDate: today,
  endDate: null,
  daysOfWeek: [dow, (dow + 2) % 7],
  notes: 'Doucement, sans douleur.',
  items: [
    { exerciseId: 'seated_shoulder_abduction', targetReps: 10, sets: 2 },
    { exerciseId: 'seated_elbow_flexion', targetReps: 8, sets: 1 },
  ],
});
check('physio sets the schedule', r.status === 200 && r.json?.items?.length === 2, r);

r = await physio.call('PUT', `/pro/patients/${patientId}/program`, {
  startDate: today, daysOfWeek: [1], items: [{ exerciseId: 'made_up', targetReps: 5 }],
});
check('unknown exercises are rejected', r.status === 400, r);

const link = (await physio.call('POST', `/pro/patients/${patientId}/access`, { kind: 'link' })).json;
const code = (await physio.call('POST', `/pro/patients/${patientId}/access`, { kind: 'code' })).json;
check('a personal link and a 6-digit code are issued', link?.secret?.length > 20 && /^\d{6}$/.test(code?.secret ?? ''), { link, code });

r = await physio.call('PUT', `/pro/patients/${patientId}/credentials`, { email: `amina-${stamp}@example.test`, password: 'amina2026', acceptTerms: true });
check('physio sets an email + password', r.status === 200, r);

// --- the three ways in --------------------------------------------------------
r = await patient.call('POST', '/patient/join', { token: link.secret });
check('patient signs in with the link', r.status === 200, r);
r = await patient2.call('POST', '/patient/code', { code: '000000' === code.secret ? '111111' : '000000' });
check('a wrong code is refused', r.status === 401, r);
r = await patient2.call('POST', '/patient/code', { code: code.secret });
check('patient signs in with the code', r.status === 200, r);
const viaEmail = new Client();
r = await viaEmail.call('POST', '/patient/login', { email: `amina-${stamp}@example.test`, password: 'amina2026', acceptTerms: true });
check('patient signs in with email + password', r.status === 200, r);
r = await viaEmail.call('POST', '/patient/login', { email: `amina-${stamp}@example.test`, password: 'wrong', acceptTerms: true });
check('a wrong password is refused', r.status === 401, r);

r = await patient.call('GET', `/patient/me?today=${today}`);
check('patient sees today is a session day', r.json?.scheduledToday === true && r.json?.program?.items?.length === 2, r.json);
check('patient sees the centre name', r.json?.center?.name === 'Centre Test', r.json);

check('the patient is asked for consent first', r.json?.consentRequired === true, r.json);

// --- consent before anything is sent -----------------------------------------------
const earlyRecord = { id: `s_${stamp}_early`, schemaVersion: 1, startedAt: new Date().toISOString(), endedAt: new Date().toISOString(), locale: 'fr', appVersion: 'smoke', exercises: [], totals: { reps: 0, quality: null, durationMs: 0, exercisesDone: 0, exercisesPlanned: 0 }, skeleton: null, video: null };
r = await patient.call('POST', '/patient/sessions', { record: earlyRecord, localDate: today, programId: null });
check('no upload is accepted before consent', r.status === 403 && r.json?.error === 'consent_required', r);
r = await patient.call('POST', '/patient/consent', { version: '2000-01-01' });
check('consent to an outdated notice is refused', r.status === 409, r);
const { CONSENT_VERSION } = await import('../src/api/types.ts').catch(() => ({ CONSENT_VERSION: '2026-12-02' }));
r = await patient.call('POST', '/patient/consent', { version: CONSENT_VERSION });
check('the patient agrees to the privacy notice', r.status === 200, r);
r = await patient.call('GET', `/patient/me?today=${today}`);
check('consent is recorded', r.json?.consentRequired === false, r.json);
r = await physio.call('GET', `/pro/patients/${patientId}?today=${today}`);
check('the physio sees the consent date', typeof r.json?.patient?.consentAt === 'string', r.json?.patient);

// --- a session goes up -----------------------------------------------------------
const sessionId = `s_${stamp}_smoke1`;
const summary = {
  exerciseId: 'seated_shoulder_abduction', exerciseVersion: 1, reps: 10, partialReps: 1, quality: 84,
  bestPeakDeg: 96, meanPeakDeg: 91, durationMs: 42000, cues: { torso_lean: 1 }, trackingQuality: 0.97,
  rejectedReps: 0, perSide: { left: { reps: 5, bestPeakDeg: 95 }, right: { reps: 5, bestPeakDeg: 96 } },
  repLog: [{ atMs: 1000, peakDeg: 92, durationMs: 3500, quality: 84, side: 'left' }],
};
const record = {
  id: sessionId, schemaVersion: 1, startedAt: new Date().toISOString(), endedAt: new Date().toISOString(),
  locale: 'fr', appVersion: 'smoke',
  exercises: [{ exerciseId: 'seated_shoulder_abduction', exerciseVersion: 1, clinicalStatus: 'draft', targetReps: 10, summary }],
  totals: { reps: 10, quality: 84, durationMs: 42000, exercisesDone: 1, exercisesPlanned: 2 },
  skeleton: { fps: 15, aspect: 1.33, indices: [11, 12], frames: [{ t: 0, p: [0.4, 0.4, 0.9, 0.6, 0.4, 0.9] }], segments: [{ exerciseIndex: 0, startT: 0 }] },
  video: null,
};
r = await patient.call('POST', '/patient/sessions', { record, localDate: today, programId: null });
check('patient uploads a session', r.status === 200 && r.json?.duplicate === false, r);
r = await patient.call('POST', '/patient/sessions', { record, localDate: today, programId: null });
check('re-uploading the same session is harmless (outbox retry)', r.status === 200 && r.json?.duplicate === true, r);

// --- the physio's day ------------------------------------------------------------
r = await physio.call('GET', `/pro/overview?today=${today}`);
check('dashboard: 1 session to review', r.json?.kpis?.toReview === 1, r.json?.kpis);
check('dashboard: today done', r.json?.todayPlan?.[0]?.status === 'done', r.json?.todayPlan);

r = await physio.call('GET', `/pro/patients?today=${today}`);
check('patient list shows adherence and review count', r.json?.[0]?.toReview === 1 && r.json?.[0]?.todayStatus === 'done', r.json);

r = await physio.call('GET', `/pro/sessions/${sessionId}`);
check('physio opens the full session with skeleton', r.json?.skeleton?.frames?.length === 1 && r.json?.patientName === 'Amina B.', r.json);

r = await physio.call('PUT', `/pro/sessions/${sessionId}/review`, {
  rating: 4, status: 'watch', commentPatient: 'Très bien ! Gardez le dos droit.', noteInternal: 'Compensation tronc à surveiller',
});
check('physio rates and reviews the session', r.status === 200 && r.json?.rating === 4, r);

r = await physio.call('GET', `/pro/overview?today=${today}`);
check('reviewed session leaves the to-review list', r.json?.kpis?.toReview === 0, r.json?.kpis);

r = await patient.call('GET', `/patient/me?today=${today}`);
const fb = r.json?.feedback?.[0]?.review;
check('patient sees the rating and comment', fb?.rating === 4 && fb?.commentPatient.includes('dos droit'), r.json?.feedback);
check('patient never sees the private note', fb && !('noteInternal' in fb), fb);

r = await physio.call('GET', `/pro/patients/${patientId}?today=${today}`);
check('patient file: calendar of 28 days with today done', r.json?.calendar?.length === 28 && r.json?.calendar?.at(-1)?.status === 'done', r.json?.calendar?.at(-1));

// --- isolation ---------------------------------------------------------------------
await other.call('POST', '/staff/signup', { centerName: 'Autre centre', name: 'Autre', email: `other-${stamp}@example.test`, password: 'motdepasse-solide', acceptTerms: true });
r = await other.call('GET', `/pro/patients/${patientId}?today=${today}`);
check("another centre cannot open this patient", r.status === 404, r);
r = await other.call('GET', `/pro/sessions/${sessionId}`);
check("another centre cannot open this session", r.status === 404, r);
r = await patient.call('GET', `/pro/overview?today=${today}`);
check('a patient cannot use the dashboard API', r.status === 401, r);

// --- revoking access ---------------------------------------------------------------
r = await physio.call('DELETE', `/pro/patients/${patientId}/access`);
r = await patient.call('GET', `/patient/me?today=${today}`);
check('"sign out everywhere" ends the patient sessions', r.status === 401, r);
r = await new Client().call('POST', '/patient/join', { token: link.secret });
check('a revoked link no longer works', r.status === 401, r);

// --- withdrawing consent ---------------------------------------------------------
const withdrawCode = (await physio.call('POST', `/pro/patients/${patientId}/access`, { kind: 'code' })).json;
const pw = new Client();
await pw.call('POST', '/patient/code', { code: withdrawCode.secret });
await pw.call('POST', '/patient/consent', { version: CONSENT_VERSION });
r = await pw.call('POST', '/patient/consent/withdraw');
check('the patient withdraws consent', r.status === 200, r);
r = await pw.call('GET', `/patient/me?today=${today}`);
check('withdrawal signs the patient out', r.status === 401, r);
r = await physio.call('GET', `/pro/patients/${patientId}?today=${today}`);
check('the physio sees consent is no longer given', r.json?.patient?.consentAt === null, r.json?.patient);

// --- operations ------------------------------------------------------------------
r = await new Client().call('GET', '/health');
check('health check answers and reaches the database', r.status === 200 && r.json?.ok === true, r);
r = await new Client().call('POST', '/client-errors', { app: 'patient', message: 'smoke test error', stack: 'at smoke', path: '/x#join=SECRET', appVersion: 'smoke' });
check('an app error report is accepted', r.status === 200, r);

// --- recovery without email ---------------------------------------------------
const owner2 = new Client();
const ownerEmail = `owner2-${stamp}@example.test`;
r = await owner2.call('POST', '/staff/signup', { centerName: 'Centre Deux', name: 'Dr Deux', email: ownerEmail, password: 'premier-motdepasse', acceptTerms: true });
const key1 = r.json?.recoveryKey;
check('a new centre gets a one-time recovery key', /^[2-9A-Z]{4}(-[2-9A-Z]{4}){3}$/.test(key1 ?? ''), r.json);
r = await owner2.call('GET', '/staff/me');
check('the recovery key is never shown again', r.status === 200 && !('recoveryKey' in (r.json ?? {})), r.json);
r = await new Client().call('POST', '/staff/recover', { email: ownerEmail, recoveryKey: 'AAAA-BBBB-CCCC-DDDD', newPassword: 'nouveau-motdepasse' });
check('a wrong recovery key is refused', r.status === 401, r);
const recovered = new Client();
r = await recovered.call('POST', '/staff/recover', { email: ownerEmail, recoveryKey: key1.toLowerCase().replaceAll('-', ' '), newPassword: 'nouveau-motdepasse' });
check('the recovery key resets the password (typing-tolerant)', r.status === 200 && r.json?.recoveryKey && r.json.recoveryKey !== key1, r);
r = await owner2.call('GET', '/staff/me');
check('recovery signs out the other devices', r.status === 401, r);
r = await new Client().call('POST', '/staff/recover', { email: ownerEmail, recoveryKey: key1, newPassword: 'encore-un-autre' });
check('a recovery key works only once', r.status === 401, r);
r = await new Client().call('POST', '/staff/login', { email: ownerEmail, password: 'premier-motdepasse', acceptTerms: true });
check('the old password no longer works', r.status === 401, r);

// --- team ---------------------------------------------------------------------
const colleagueEmail = `physio-${stamp}@example.test`;
r = await physio.call('POST', '/pro/team', { name: 'Yassine K.', email: colleagueEmail, password: 'temporaire-123', acceptTerms: true });
check('the owner adds a colleague', r.status === 200 && !!r.json?.id, r);
const colleagueId = r.json?.id;
const colleague = new Client();
r = await colleague.call('POST', '/staff/login', { email: colleagueEmail, password: 'temporaire-123', acceptTerms: true });
check('the colleague signs in and must change the password', r.status === 200 && r.json?.staff?.mustChangePassword === true, r.json);
r = await colleague.call('GET', `/pro/overview?today=${today}`);
check('nothing else works before the change', r.status === 403 && r.json?.error === 'password_change_required', r);
r = await colleague.call('POST', '/staff/password', { currentPassword: 'temporaire-123', newPassword: 'mon-propre-mdp' });
check('the colleague sets their own password', r.status === 200 && r.json?.staff?.mustChangePassword === false, r.json);
r = await colleague.call('GET', `/pro/overview?today=${today}`);
check('the colleague sees the centre', r.status === 200 && r.json?.kpis?.activePatients === 1, r.json?.kpis);
r = await colleague.call('PUT', `/pro/sessions/${sessionId}/review`, { rating: 5, status: 'good', commentPatient: 'Parfait.', noteInternal: '' });
check('a colleague can review sessions', r.status === 200, r);
r = await colleague.call('POST', '/pro/team', { name: 'X Y', email: `x-${stamp}@example.test`, password: 'abcdefgh', acceptTerms: true });
check('a colleague cannot manage the team', r.status === 403, r);
r = await colleague.call('DELETE', `/pro/patients/${patientId}`, { confirmName: 'Amina' });
check('a colleague cannot erase a patient', r.status === 403, r);

// --- data rights --------------------------------------------------------------
r = await physio.call('GET', `/pro/patients/${patientId}/export`);
check('the owner exports the whole patient file', r.status === 200 && r.json?.sessions?.length === 1 && !!r.json.sessions[0].skeleton && r.json.programs?.length >= 1, r.json && { sessions: r.json.sessions?.length });
// A phone signed in right before the erasure, to prove it gets signed out.
const freshCode = (await physio.call('POST', `/pro/patients/${patientId}/access`, { kind: 'code' })).json;
const patient3 = new Client();
await patient3.call('POST', '/patient/code', { code: freshCode.secret });
r = await patient3.call('GET', `/patient/me?today=${today}`);
check('a phone is signed in before the erasure', r.status === 200, r);
r = await physio.call('DELETE', `/pro/patients/${patientId}`, { confirmName: 'Fatima' });
check('erasure needs the right name typed', r.status === 400, r);
r = await physio.call('DELETE', `/pro/patients/${patientId}`, { confirmName: 'amina' });
check('the owner erases the patient', r.status === 200, r);
r = await physio.call('GET', `/pro/patients/${patientId}?today=${today}`);
check('nothing of the patient remains', r.status === 404, r);
r = await physio.call('GET', `/pro/sessions/${sessionId}`);
check('their sessions are gone too', r.status === 404, r);
r = await patient3.call('GET', `/patient/me?today=${today}`);
check('their phones are signed out', r.status === 401, r);

r = await physio.call('DELETE', `/pro/team/${colleagueId}`);
check('the owner removes the colleague', r.status === 200, r);
r = await colleague.call('GET', `/pro/overview?today=${today}`);
check('a removed colleague is signed out', r.status === 401, r);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
