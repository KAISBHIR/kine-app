import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import type { SessionRecord } from '@kine/shared';
import { CONSENT_VERSION, type PatientMeDto, type UploadSessionBody } from '../../src/api/types';
import { isScheduled, nextScheduled } from '../../src/api/schedule';
import {
  endAllSessions,
  endSession,
  guardAttempts,
  hashCode,
  recordFailure,
  requireAppHeader,
  requirePatient,
  sha256,
  startSession,
  verifyPassword,
} from '../auth';
import { activeProgram, SESSION_COLS, SESSION_JOINS, toReview, toSummary, type SessionRow } from '../data';
import { one, q, tx } from '../db';
import { date, email, HttpError, readJson, str, type Router } from '../http';

/** Consented camera video: the only real images the product ever stores. */
const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

export function patientRoutes(r: Router): void {
  // --- three ways in ------------------------------------------------------------

  /** Personal link / QR code. The token travels in the URL fragment, never in server logs. */
  r.on('POST', '/patient/join', async (ctx) => {
    requireAppHeader(ctx);
    const b = await readJson<{ token?: unknown }>(ctx);
    const token = str(b.token, 'token', { min: 20, max: 200 });
    const key = `join:${ctx.ip}`;
    await guardAttempts(key);
    const row = await useAccess('link', sha256(token));
    if (!row) {
      await recordFailure(key);
      throw new HttpError(401, 'invalid_link');
    }
    await startSession(ctx, 'patient', row.patient_id, row.center_id);
    return { ok: true };
  });

  /** 6-digit code. */
  r.on('POST', '/patient/code', async (ctx) => {
    requireAppHeader(ctx);
    const b = await readJson<{ code?: unknown }>(ctx);
    const code = str(b.code, 'code', { min: 6, max: 12 }).replace(/\D/g, '');
    if (code.length !== 6) throw new HttpError(400, 'invalid', 'code must be 6 digits');
    const key = `code:${ctx.ip}`;
    await guardAttempts(key);
    const row = await useAccess('code', hashCode(code));
    if (!row) {
      await recordFailure(key);
      throw new HttpError(401, 'invalid_code');
    }
    await startSession(ctx, 'patient', row.patient_id, row.center_id);
    return { ok: true };
  });

  /** Email + password. */
  r.on('POST', '/patient/login', async (ctx) => {
    requireAppHeader(ctx);
    const b = await readJson<Record<string, unknown>>(ctx);
    const mail = email(b.email);
    const password = str(b.password, 'password', { min: 1, max: 200 });
    const key = `plogin:${ctx.ip}`;
    await guardAttempts(key);
    const p = await one<{ id: string; center_id: string; password_hash: string | null }>(
      `select id, center_id, password_hash from patients where email = $1 and status <> 'archived'`,
      [mail],
    );
    if (!p || !(await verifyPassword(password, p.password_hash))) {
      await recordFailure(key);
      throw new HttpError(401, 'bad_credentials');
    }
    await startSession(ctx, 'patient', p.id, p.center_id);
    return { ok: true };
  });

  r.on('POST', '/patient/logout', async (ctx) => {
    requireAppHeader(ctx);
    await endSession(ctx, 'patient');
    return { ok: true };
  });

  // --- today --------------------------------------------------------------------

  r.on('GET', '/patient/me', async (ctx) => {
    const s = await requirePatient(ctx);
    const today = date(ctx.query.get('today'), 'today');
    const p = await one<{ first_name: string; locale: string; center_name: string; consent_version: string | null }>(
      `select p.first_name, p.locale, p.consent_version, c.name as center_name
         from patients p join centers c on c.id = p.center_id where p.id = $1`,
      [s.patientId],
    );
    const program = await activeProgram(s.patientId);
    const doneToday = await one('select 1 from sessions where patient_id = $1 and local_date = $2', [
      s.patientId,
      today,
    ]);
    const reviewed = await q<SessionRow>(
      `select ${SESSION_COLS} from sessions s ${SESSION_JOINS}
        where s.patient_id = $1 and r.session_id is not null
        order by r.updated_at desc limit 3`,
      [s.patientId],
    );
    const dto: PatientMeDto = {
      patient: { id: s.patientId, firstName: p!.first_name, locale: p!.locale },
      center: { name: p!.center_name },
      consentRequired: p!.consent_version !== CONSENT_VERSION,
      program,
      scheduledToday: isScheduled(program, today),
      doneToday: doneToday !== null,
      nextDate: nextScheduled(program, today),
      // The private note stays with the physio.
      feedback: reviewed.map((row) => ({ sessionId: row.id, localDate: row.local_date, review: toReview(row, false)! })),
    };
    return dto;
  });

  /** The patient agrees to the privacy notice shown in the app. */
  r.on('POST', '/patient/consent', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requirePatient(ctx);
    const b = await readJson<{ version?: unknown }>(ctx);
    if (b.version !== CONSENT_VERSION) throw new HttpError(409, 'stale_notice');
    await q('update patients set consent_at = now(), consent_version = $1 where id = $2', [CONSENT_VERSION, s.patientId]);
    return { ok: true };
  });

  /**
   * Withdrawing consent: nothing more is uploaded and every device of the
   * patient is signed out. What the centre already holds stays until the
   * centre erases it (the patient is told to ask).
   */
  r.on('POST', '/patient/consent/withdraw', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requirePatient(ctx);
    await q('update patients set consent_at = null, consent_version = null where id = $1', [s.patientId]);
    await endAllSessions(s.patientId);
    return { ok: true };
  });

  r.on('GET', '/patient/sessions', async (ctx) => {
    const s = await requirePatient(ctx);
    const rows = await q<SessionRow>(
      `select ${SESSION_COLS} from sessions s ${SESSION_JOINS}
        where s.patient_id = $1 order by s.started_at desc limit 100`,
      [s.patientId],
    );
    return rows.map((row) => toSummary(row, false));
  });

  // --- uploads ------------------------------------------------------------------

  /**
   * A finished session. Idempotent on the session id the phone generated, so
   * the offline outbox can retry blindly after a dropped connection.
   */
  r.on('POST', '/patient/sessions', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requirePatient(ctx);
    await requireConsent(s.patientId);
    const b = await readJson<UploadSessionBody>(ctx);
    const rec = validRecord(b.record);
    const localDate = date(b.localDate, 'localDate');
    const program = await activeProgram(s.patientId);
    const programId = b.programId && program?.id === b.programId ? program.id : null;

    const exists = await one<{ patient_id: string }>('select patient_id from sessions where id = $1', [rec.id]);
    if (exists) {
      if (exists.patient_id !== s.patientId) throw new HttpError(409, 'conflict');
      return { id: rec.id, duplicate: true };
    }
    await tx([
      {
        text: `insert into sessions (id, patient_id, center_id, program_id, local_date, started_at, ended_at,
                 totals, exercises, schema_version, app_version, video_meta)
               values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12::jsonb)`,
        params: [
          rec.id,
          s.patientId,
          s.centerId,
          programId,
          localDate,
          rec.startedAt,
          rec.endedAt,
          JSON.stringify(rec.totals),
          JSON.stringify(rec.exercises),
          rec.schemaVersion,
          String(rec.appVersion ?? '').slice(0, 40),
          rec.video ? JSON.stringify(rec.video) : null,
        ],
      },
      ...(rec.skeleton
        ? [
            {
              text: 'insert into session_skeletons (session_id, track) values ($1, $2::jsonb)',
              params: [rec.id, JSON.stringify(rec.skeleton)],
            },
          ]
        : []),
    ]);
    return { id: rec.id, duplicate: false };
  });

  /**
   * Token exchange for the browser's direct upload of a consented video to
   * the private Blob store. Videos are far over the 4.5 MB function limit, so
   * they never pass through this server: the phone sends them straight to
   * storage, with a token scoped to this patient's own path.
   */
  r.on('POST', '/patient/video-upload', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requirePatient(ctx);
    await requireConsent(s.patientId);
    const body = await readJson<HandleUploadBody>(ctx);
    const prefix = `videos/${s.patientId}/`;
    return handleUpload({
      body,
      request: ctx.req,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith(prefix) || pathname.includes('..')) throw new HttpError(403, 'forbidden');
        return {
          allowedContentTypes: ['video/webm', 'video/mp4', 'video/quicktime'],
          maximumSizeInBytes: MAX_VIDEO_BYTES,
          addRandomSuffix: true,
        };
      },
      // No completion webhook: the phone confirms the upload itself through
      // /patient/sessions/:id/video, which also works on localhost.
    });
  });

  /** The phone confirms where the video landed; only paths inside its own folder are accepted. */
  r.on('POST', '/patient/sessions/:id/video', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requirePatient(ctx);
    const b = await readJson<{ pathname?: unknown; contentType?: unknown; size?: unknown }>(ctx);
    const pathname = str(b.pathname, 'pathname', { min: 10, max: 300 });
    if (!pathname.startsWith(`videos/${s.patientId}/`) || pathname.includes('..')) {
      throw new HttpError(403, 'forbidden');
    }
    const meta = {
      consent: true,
      mimeType: str(b.contentType, 'contentType', { max: 80 }),
      sizeBytes: typeof b.size === 'number' ? b.size : 0,
    };
    const row = await one(
      `update sessions set video_pathname = $1, video_meta = $2::jsonb
        where id = $3 and patient_id = $4 returning id`,
      [pathname, JSON.stringify(meta), ctx.params.id, s.patientId],
    );
    if (!row) throw new HttpError(404, 'not_found');
    return { ok: true };
  });
}

/** Nothing reaches the centre without the patient's agreement to the current notice. */
async function requireConsent(patientId: string): Promise<void> {
  const row = await one<{ consent_version: string | null }>('select consent_version from patients where id = $1', [patientId]);
  if (row?.consent_version !== CONSENT_VERSION) throw new HttpError(403, 'consent_required');
}

/** A link or code that is valid right now, marked as used. */
async function useAccess(kind: 'link' | 'code', hash: string) {
  return one<{ patient_id: string; center_id: string }>(
    `update patient_access a set last_used_at = now()
       from patients p
      where a.secret_hash = $1 and a.kind = $2 and a.revoked_at is null and a.expires_at > now()
        and p.id = a.patient_id and p.status <> 'archived'
      returning a.patient_id, p.center_id`,
    [hash, kind],
  );
}

/** Shape-check an uploaded record: the server stores it, so it must be what it claims. */
function validRecord(v: unknown): SessionRecord {
  const r = v as SessionRecord;
  if (!r || typeof r !== 'object') throw new HttpError(400, 'invalid', 'record');
  if (typeof r.id !== 'string' || !/^s_[a-z0-9_]{6,40}$/.test(r.id)) throw new HttpError(400, 'invalid', 'record.id');
  if (r.schemaVersion !== 1) throw new HttpError(400, 'invalid', 'record.schemaVersion');
  if (Number.isNaN(Date.parse(r.startedAt)) || Number.isNaN(Date.parse(r.endedAt))) {
    throw new HttpError(400, 'invalid', 'record dates');
  }
  if (!Array.isArray(r.exercises) || r.exercises.length > 40) throw new HttpError(400, 'invalid', 'record.exercises');
  if (!r.totals || typeof r.totals.reps !== 'number') throw new HttpError(400, 'invalid', 'record.totals');
  return r;
}
