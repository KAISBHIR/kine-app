import { CONSENT_VERSION, type PatientMeDto, type ProgramDto } from '../api/types';
import { ApiError, get, post } from '../api/client';
import { localDateOf } from '../api/schedule';
import type { ProgramItem } from '../profile';

/**
 * Who is using the patient app:
 *   account  a patient of a centre (signed in by link, code or email)
 *   demo     the local, no-account demo (profile in localStorage)
 *   none     nobody yet: show the welcome screen
 */
export type Mode = 'account' | 'demo' | 'none';

let me: PatientMeDto | null = null;
const DEMO_KEY = 'kine.demo.v1';

export function account(): PatientMeDto | null {
  return me;
}

export function isDemo(): boolean {
  try {
    return localStorage.getItem(DEMO_KEY) === '1';
  } catch {
    return false;
  }
}

export function setDemo(on: boolean): void {
  try {
    if (on) localStorage.setItem(DEMO_KEY, '1');
    else localStorage.removeItem(DEMO_KEY);
  } catch {
    // Private mode: demo lasts this visit only.
  }
}

/** Refreshes the signed-in patient. Offline keeps the last known state. */
export async function refreshAccount(): Promise<Mode> {
  try {
    me = await get<PatientMeDto>(`/patient/me?today=${localDateOf()}`);
    cacheMe(me);
    return 'account';
  } catch (e) {
    if (e instanceof ApiError && e.status === 0) {
      me = cachedMe();
      if (me) return 'account';
    } else {
      me = null;
      cacheMe(null);
    }
  }
  return isDemo() ? 'demo' : 'none';
}

/** A link opened from the physio's QR code: #join=<token>. */
export function joinTokenFromUrl(): string | null {
  const m = /[#&]join=([A-Za-z0-9_-]{20,200})/.exec(location.hash);
  return m ? m[1]! : null;
}

export function clearJoinFromUrl(): void {
  history.replaceState(null, '', location.pathname + location.search);
}

export async function joinWithLink(token: string): Promise<void> {
  await post('/patient/join', { token });
}

export async function joinWithCode(code: string): Promise<void> {
  await post('/patient/code', { code });
}

export async function joinWithEmail(email: string, password: string): Promise<void> {
  await post('/patient/login', { email, password });
}

export async function acceptConsent(): Promise<void> {
  await post('/patient/consent', { version: CONSENT_VERSION });
}

/** Stops all uploads and signs every device of the patient out (server side). */
export async function withdrawConsent(): Promise<void> {
  await post('/patient/consent/withdraw');
  me = null;
  cacheMe(null);
}

export async function signOut(): Promise<void> {
  try {
    await post('/patient/logout');
  } catch {
    // Offline: the cookie stays, but the app forgets the account locally.
  }
  me = null;
  cacheMe(null);
}

/**
 * The prescribed programme as a run: each set is one pass of the exercise.
 * Sets are labelled so the HUD can say "série 2/3".
 */
export function programRun(program: ProgramDto): ProgramItem[] {
  const out: ProgramItem[] = [];
  for (const item of program.items) {
    for (let n = 1; n <= item.sets; n++) {
      out.push({
        exerciseId: item.exerciseId,
        targetReps: item.targetReps,
        ...(item.sets > 1 ? { set: { n, of: item.sets } } : {}),
      });
    }
  }
  return out;
}

// The last known account, so a patient opening the app offline still sees their plan.
const ME_KEY = 'kine.me.v1';
function cacheMe(v: PatientMeDto | null): void {
  try {
    if (v) localStorage.setItem(ME_KEY, JSON.stringify(v));
    else localStorage.removeItem(ME_KEY);
  } catch {
    // ignore
  }
}
function cachedMe(): PatientMeDto | null {
  try {
    const raw = localStorage.getItem(ME_KEY);
    return raw ? (JSON.parse(raw) as PatientMeDto) : null;
  } catch {
    return null;
  }
}
