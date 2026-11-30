import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { one, q } from './db';
import { HttpError, setCookie, type Ctx } from './http';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const STAFF_COOKIE = 'kine_staff';
export const PATIENT_COOKIE = 'kine_patient';
const STAFF_DAYS = 14;
/** Elderly patients must not be logged out: a patient device stays signed in for a year. */
const PATIENT_DAYS = 365;

// --- secrets ------------------------------------------------------------------

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, 32);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [scheme, saltB64, keyB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const got = await scryptAsync(pw, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(expected, got);
}

/** SHA-256 of a high-entropy secret (session tokens, access links). */
export function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

/**
 * Access codes are only 6 digits, so a bare hash would be trivially reversed
 * from a leaked table. They are peppered with a server-side secret.
 */
export function hashCode(code: string): string {
  const pepper = process.env.ACCESS_CODE_PEPPER ?? process.env.POSTGRES_PASSWORD ?? 'dev-pepper';
  return createHash('sha256').update(`${pepper}:code:${code}`).digest('hex');
}

/**
 * A recovery key, shown once when the centre is created: the way back in for
 * a physio who forgot her password, without depending on email delivery.
 * 16 characters from an alphabet with no look-alikes (0/O, 1/I/L) ≈ 80 bits.
 */
const RECOVERY_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function newRecoveryKey(): string {
  const bytes = randomBytes(16);
  let out = '';
  for (let i = 0; i < 16; i++) {
    out += RECOVERY_ALPHABET[bytes[i]! % RECOVERY_ALPHABET.length];
    if (i % 4 === 3 && i < 15) out += '-';
  }
  return out;
}

export function hashRecoveryKey(key: string): string {
  const normalized = key.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const pepper = process.env.ACCESS_CODE_PEPPER ?? process.env.POSTGRES_PASSWORD ?? 'dev-pepper';
  return createHash('sha256').update(`${pepper}:recovery:${normalized}`).digest('hex');
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

// --- sessions -------------------------------------------------------------------

export interface StaffSession {
  staffId: string;
  centerId: string;
  role: 'owner' | 'physio';
}

export interface PatientSession {
  patientId: string;
  centerId: string;
}

export async function startSession(
  ctx: Ctx,
  role: 'staff' | 'patient',
  subjectId: string,
  centerId: string,
): Promise<void> {
  const token = newToken();
  const days = role === 'staff' ? STAFF_DAYS : PATIENT_DAYS;
  await q(
    `insert into auth_sessions (token_hash, role, subject_id, center_id, expires_at, user_agent)
     values ($1, $2, $3, $4, now() + ($5 || ' days')::interval, $6)`,
    [sha256(token), role, subjectId, centerId, String(days), String(ctx.req.headers['user-agent'] ?? '').slice(0, 300)],
  );
  setCookie(ctx, role === 'staff' ? STAFF_COOKIE : PATIENT_COOKIE, token, days * 86_400);
}

export async function endSession(ctx: Ctx, role: 'staff' | 'patient'): Promise<void> {
  const name = role === 'staff' ? STAFF_COOKIE : PATIENT_COOKIE;
  const token = ctx.cookies[name];
  if (token) await q('delete from auth_sessions where token_hash = $1', [sha256(token)]);
  setCookie(ctx, name, '', 0);
}

async function lookup(ctx: Ctx, role: 'staff' | 'patient'): Promise<{ subject_id: string; center_id: string } | null> {
  const token = ctx.cookies[role === 'staff' ? STAFF_COOKIE : PATIENT_COOKIE];
  if (!token) return null;
  return one<{ subject_id: string; center_id: string }>(
    `update auth_sessions set last_seen_at = now()
      where token_hash = $1 and role = $2 and expires_at > now()
      returning subject_id, center_id`,
    [sha256(token), role],
  );
}

/**
 * A signed-in staff member. A colleague created with a temporary password
 * must replace it before using anything else — enforced here, not only in
 * the interface.
 */
export async function requireStaff(ctx: Ctx, opts: { allowPasswordChange?: boolean } = {}): Promise<StaffSession> {
  const s = await lookup(ctx, 'staff');
  if (!s) throw new HttpError(401, 'unauthenticated');
  const st = await one<{ role: 'owner' | 'physio'; must_change_password: boolean }>(
    'select role, must_change_password from staff where id = $1',
    [s.subject_id],
  );
  if (!st) throw new HttpError(401, 'unauthenticated');
  if (st.must_change_password && !opts.allowPasswordChange) throw new HttpError(403, 'password_change_required');
  return { staffId: s.subject_id, centerId: s.center_id, role: st.role };
}

/** The centre owner only: team, deletion, centre settings. */
export async function requireOwner(ctx: Ctx): Promise<StaffSession> {
  const s = await requireStaff(ctx);
  if (s.role !== 'owner') throw new HttpError(403, 'owner_only');
  return s;
}

export async function requirePatient(ctx: Ctx): Promise<PatientSession> {
  const s = await lookup(ctx, 'patient');
  if (!s) throw new HttpError(401, 'unauthenticated');
  const p = await one<{ status: string }>('select status from patients where id = $1', [s.subject_id]);
  if (!p || p.status === 'archived') throw new HttpError(401, 'unauthenticated');
  return { patientId: s.subject_id, centerId: s.center_id };
}

/** Every session of a patient ends (access reset, archived patient). */
export async function endAllSessions(subjectId: string): Promise<void> {
  await q('delete from auth_sessions where subject_id = $1', [subjectId]);
}

// --- brute-force protection ---------------------------------------------------

/**
 * At most `max` failed attempts per key in 15 minutes. A 6-digit code has a
 * million values; 10 tries per IP per quarter hour makes guessing hopeless.
 */
export async function guardAttempts(key: string, max = 10): Promise<void> {
  const row = await one<{ n: number }>(
    `select count(*)::int as n from login_attempts where key = $1 and created_at > now() - interval '15 minutes'`,
    [key],
  );
  if ((row?.n ?? 0) >= max) throw new HttpError(429, 'too_many_attempts');
}

export async function recordFailure(key: string): Promise<void> {
  await q('insert into login_attempts (key) values ($1)', [key]);
  // Opportunistic cleanup so the table never grows without bound.
  if (Math.random() < 0.05) await q(`delete from login_attempts where created_at < now() - interval '1 day'`);
}

/** CSRF guard: browsers never send this custom header cross-site without CORS approval. */
export function requireAppHeader(ctx: Ctx): void {
  if (ctx.req.headers['x-kine'] !== '1') throw new HttpError(403, 'forbidden');
}
