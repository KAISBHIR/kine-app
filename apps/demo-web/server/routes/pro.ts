import { issueSignedToken, presignUrl } from '@vercel/blob';
import { listExercises } from '@kine/exercise-library';
import {
  CONSENT_VERSION,
  TERMS_VERSION,
  type AccessIssued,
  DayStatus,
  NewPatientBody,
  OverviewDto,
  PatientDetailDto,
  PatientListItemDto,
  ReviewBody,
  SessionDetailDto,
  StaffMeDto,
} from '../../src/api/types';
import { addDays, adherence, dayStatus, isScheduled } from '../../src/api/schedule';
import {
  endAllSessions,
  endSession,
  guardAttempts,
  hashCode,
  hashPassword,
  hashRecoveryKey,
  newRecoveryKey,
  newCode,
  newToken,
  recordFailure,
  requireAppHeader,
  requireStaff,
  sha256,
  startSession,
  verifyPassword,
} from '../auth';
import { activeProgram, activePrograms, SESSION_COLS, SESSION_JOINS, toReview, toSummary, type SessionRow } from '../data';
import { iso, one, q, tx } from '../db';
import { date, email, HttpError, int, optStr, readJson, str, uuid, type Ctx, type Router } from '../http';

const EXERCISE_IDS = new Set(listExercises().map((e) => e.id));
const AREAS = new Set(['shoulder', 'knee', 'hip', 'ankle', 'back', 'other']);
const LOCALES = new Set(['fr', 'ar', 'en']);
const LINK_DAYS = 30;
const CODE_DAYS = 7;

export function proRoutes(r: Router): void {
  // --- account ----------------------------------------------------------------

  r.on('POST', '/staff/signup', async (ctx) => {
    requireAppHeader(ctx);
    const b = await readJson<Record<string, unknown>>(ctx);
    const centerName = str(b.centerName, 'centerName', { min: 2, max: 120 });
    const name = str(b.name, 'name', { min: 2, max: 120 });
    const mail = email(b.email);
    const password = str(b.password, 'password', { min: 8, max: 200 });
    if (b.acceptTerms !== true) throw new HttpError(400, 'terms_required');
    await guardAttempts(`signup:${ctx.ip}`, 5);
    if (await one('select 1 from staff where email = $1', [mail])) {
      throw new HttpError(409, 'email_taken');
    }
    const hash = await hashPassword(password);
    const recoveryKey = newRecoveryKey();
    const center = await one<{ id: string }>('insert into centers (name) values ($1) returning id', [centerName]);
    const staff = await one<{ id: string }>(
      `insert into staff (center_id, email, name, password_hash, role, recovery_hash, terms_at, terms_version)
       values ($1, $2, $3, $4, 'owner', $5, now(), $6) returning id`,
      [center!.id, mail, name, hash, hashRecoveryKey(recoveryKey), TERMS_VERSION],
    );
    await recordFailure(`signup:${ctx.ip}`); // counts sign-ups too: 5 centres per IP per 15 min
    await startSession(ctx, 'staff', staff!.id, center!.id);
    return { ...(await staffMe(staff!.id)), recoveryKey };
  });

  r.on('POST', '/staff/login', async (ctx) => {
    requireAppHeader(ctx);
    const b = await readJson<Record<string, unknown>>(ctx);
    const mail = email(b.email);
    const password = str(b.password, 'password', { min: 1, max: 200 });
    const key = `staff:${ctx.ip}`;
    await guardAttempts(key);
    const s = await one<{ id: string; center_id: string; password_hash: string }>(
      'select id, center_id, password_hash from staff where email = $1',
      [mail],
    );
    if (!s || !(await verifyPassword(password, s.password_hash))) {
      await recordFailure(key);
      throw new HttpError(401, 'bad_credentials');
    }
    await startSession(ctx, 'staff', s.id, s.center_id);
    return staffMe(s.id);
  });

  r.on('POST', '/staff/logout', async (ctx) => {
    requireAppHeader(ctx);
    await endSession(ctx, 'staff');
    return { ok: true };
  });

  r.on('GET', '/staff/me', async (ctx) => {
    const s = await requireStaff(ctx, { allowPasswordChange: true });
    return staffMe(s.staffId);
  });

  // --- today --------------------------------------------------------------------

  r.on('GET', '/pro/overview', async (ctx) => {
    const s = await requireStaff(ctx);
    const today = date(ctx.query.get('today'), 'today');
    const patients = await q<{ id: string; first_name: string; last_name: string }>(
      `select id, first_name, last_name from patients where center_id = $1 and status = 'active' order by first_name`,
      [s.centerId],
    );
    const programs = await activePrograms(patients.map((p) => p.id));
    const recent = await q<{ patient_id: string; local_date: string; id: string }>(
      `select patient_id, local_date::text as local_date, id from sessions
        where center_id = $1 and local_date > $2::date - 8 order by started_at`,
      [s.centerId, today],
    );
    const datesBy = new Map<string, Set<string>>();
    const todaySession = new Map<string, string>();
    for (const row of recent) {
      if (!datesBy.has(row.patient_id)) datesBy.set(row.patient_id, new Set());
      datesBy.get(row.patient_id)!.add(row.local_date);
      if (row.local_date === today) todaySession.set(row.patient_id, row.id);
    }

    const todayPlan: OverviewDto['todayPlan'] = [];
    let scheduledToday = 0;
    let doneToday = 0;
    let due = 0;
    let done = 0;
    for (const p of patients) {
      const prog = programs.get(p.id) ?? null;
      const dates = datesBy.get(p.id) ?? new Set<string>();
      const status = dayStatus(prog, today, today, dates.has(today));
      if (isScheduled(prog, today)) scheduledToday++;
      if (status === 'done') doneToday++;
      if (status !== 'rest') {
        todayPlan.push({
          patientId: p.id,
          patientName: fullName(p.first_name, p.last_name),
          status,
          sessionId: todaySession.get(p.id) ?? null,
        });
      }
      // Centre adherence counts every session due, across all patients.
      for (let i = 6; i >= 0; i--) {
        const d = addDays(today, -i);
        if (!isScheduled(prog, d) || (d === today && !dates.has(d))) continue;
        due++;
        if (dates.has(d)) done++;
      }
    }

    const toReviewRows = await q<SessionRow & { first_name: string; last_name: string }>(
      `select ${SESSION_COLS}, p.first_name, p.last_name
         from sessions s join patients p on p.id = s.patient_id ${SESSION_JOINS}
        where s.center_id = $1 and r.session_id is null and p.status <> 'archived'
        order by s.started_at desc limit 50`,
      [s.centerId],
    );

    const order: Record<DayStatus, number> = { missed: 0, planned: 1, done: 2, extra: 3, rest: 4 };
    todayPlan.sort((a, b) => order[a.status] - order[b.status] || a.patientName.localeCompare(b.patientName));

    const dto: OverviewDto = {
      today,
      kpis: {
        activePatients: patients.length,
        scheduledToday,
        doneToday,
        toReview: toReviewRows.length,
        adherence7: due ? done / due : null,
      },
      toReview: toReviewRows.map((row) => ({
        ...toSummary(row, true),
        patientId: row.patient_id,
        patientName: fullName(row.first_name, row.last_name),
      })),
      todayPlan,
    };
    return dto;
  });

  // --- patients -------------------------------------------------------------------

  r.on('GET', '/pro/patients', async (ctx) => {
    const s = await requireStaff(ctx);
    const today = date(ctx.query.get('today'), 'today');
    const rows = await q<{
      id: string;
      first_name: string;
      last_name: string;
      status: PatientListItemDto['status'];
      area: string;
      last_at: Date | null;
      last_quality: number | null;
      to_review: number;
      consent_version: string | null;
    }>(
      `select p.id, p.first_name, p.last_name, p.status, p.area, p.consent_version,
              (select max(started_at) from sessions s where s.patient_id = p.id) as last_at,
              (select (totals->>'quality')::int from sessions s where s.patient_id = p.id
                order by started_at desc limit 1) as last_quality,
              (select count(*)::int from sessions s left join reviews r on r.session_id = s.id
                where s.patient_id = p.id and r.session_id is null) as to_review
         from patients p where p.center_id = $1 and p.status <> 'archived'
        order by p.status, p.first_name, p.last_name`,
      [s.centerId],
    );
    const programs = await activePrograms(rows.map((p) => p.id));
    const recent = await q<{ patient_id: string; local_date: string }>(
      `select distinct patient_id, local_date::text as local_date from sessions
        where center_id = $1 and local_date > $2::date - 15`,
      [s.centerId, today],
    );
    const datesBy = new Map<string, Set<string>>();
    for (const row of recent) {
      if (!datesBy.has(row.patient_id)) datesBy.set(row.patient_id, new Set());
      datesBy.get(row.patient_id)!.add(row.local_date);
    }
    return rows.map((p): PatientListItemDto => {
      const prog = programs.get(p.id) ?? null;
      const dates = datesBy.get(p.id) ?? new Set<string>();
      return {
        id: p.id,
        firstName: p.first_name,
        lastName: p.last_name,
        status: p.status,
        area: p.area,
        hasProgram: prog !== null,
        consent: p.consent_version === CONSENT_VERSION,
        todayStatus: dayStatus(prog, today, today, dates.has(today)),
        adherence14: adherence(prog, today, 14, dates),
        lastSessionAt: p.last_at ? iso(p.last_at) : null,
        lastQuality: p.last_quality,
        toReview: p.to_review,
      };
    });
  });

  r.on('POST', '/pro/patients', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireStaff(ctx);
    const b = await readJson<NewPatientBody>(ctx);
    const area = b.area && AREAS.has(b.area) ? b.area : 'shoulder';
    const locale = b.locale && LOCALES.has(b.locale) ? b.locale : 'fr';
    const row = await one<{ id: string }>(
      `insert into patients (center_id, first_name, last_name, birth_year, area, condition_note, locale, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [
        s.centerId,
        str(b.firstName, 'firstName', { min: 1, max: 80 }),
        optStr(b.lastName, 'lastName', 80),
        b.birthYear ? int(b.birthYear, 'birthYear', 1900, 2025) : null,
        area,
        optStr(b.conditionNote, 'conditionNote', 2000),
        locale,
        s.staffId,
      ],
    );
    return { id: row!.id };
  });

  r.on('GET', '/pro/patients/:id', async (ctx) => {
    const s = await requireStaff(ctx);
    const id = uuid(ctx.params.id!);
    const today = date(ctx.query.get('today'), 'today');
    const p = await ownPatient(s.centerId, id);
    const program = await activeProgram(id);
    const sessions = await q<SessionRow>(
      `select ${SESSION_COLS} from sessions s ${SESSION_JOINS}
        where s.patient_id = $1 order by s.started_at desc limit 200`,
      [id],
    );
    const byDate = new Map<string, SessionRow>();
    for (const row of [...sessions].reverse()) byDate.set(row.local_date, row);
    const calendar: PatientDetailDto['calendar'] = [];
    for (let i = 27; i >= 0; i--) {
      const d = addDays(today, -i);
      const row = byDate.get(d) ?? null;
      calendar.push({
        date: d,
        status: dayStatus(program, d, today, row !== null),
        sessionId: row?.id ?? null,
        quality: row?.totals.quality ?? null,
      });
    }
    const access = await q<{ kind: 'link' | 'code'; expires_at: Date }>(
      `select kind, expires_at from patient_access
        where patient_id = $1 and revoked_at is null and expires_at > now()`,
      [id],
    );
    const link = access.find((a) => a.kind === 'link');
    const code = access.find((a) => a.kind === 'code');
    const dto: PatientDetailDto = {
      patient: {
        id: p.id,
        firstName: p.first_name,
        lastName: p.last_name,
        birthYear: p.birth_year,
        area: p.area,
        conditionNote: p.condition_note,
        locale: p.locale,
        email: p.email,
        status: p.status,
        createdAt: iso(p.created_at),
        consentAt: p.consent_version === CONSENT_VERSION && p.consent_at ? iso(p.consent_at) : null,
      },
      program,
      sessions: sessions.map((row) => toSummary(row, true)),
      calendar,
      access: {
        link: link ? { expiresAt: iso(link.expires_at) } : null,
        code: code ? { expiresAt: iso(code.expires_at) } : null,
        email: p.email !== null && p.has_password,
      },
    };
    return dto;
  });

  r.on('PATCH', '/pro/patients/:id', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireStaff(ctx);
    const id = uuid(ctx.params.id!);
    await ownPatient(s.centerId, id);
    const b = await readJson<Record<string, unknown>>(ctx);
    const sets: string[] = [];
    const params: unknown[] = [];
    const set = (col: string, v: unknown) => {
      params.push(v);
      sets.push(`${col} = $${params.length}`);
    };
    if ('firstName' in b) set('first_name', str(b.firstName, 'firstName', { min: 1, max: 80 }));
    if ('lastName' in b) set('last_name', optStr(b.lastName, 'lastName', 80));
    if ('birthYear' in b) set('birth_year', b.birthYear ? int(b.birthYear, 'birthYear', 1900, 2025) : null);
    if ('area' in b && typeof b.area === 'string' && AREAS.has(b.area)) set('area', b.area);
    if ('conditionNote' in b) set('condition_note', optStr(b.conditionNote, 'conditionNote', 2000));
    if ('locale' in b && typeof b.locale === 'string' && LOCALES.has(b.locale)) set('locale', b.locale);
    if ('status' in b && ['active', 'paused', 'archived'].includes(String(b.status))) set('status', b.status);
    if (sets.length) {
      params.push(id);
      await q(`update patients set ${sets.join(', ')} where id = $${params.length}`, params);
    }
    if (b.status === 'archived') await endAllSessions(id);
    return { ok: true };
  });

  // --- programme ------------------------------------------------------------------

  r.on('PUT', '/pro/patients/:id/program', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireStaff(ctx);
    const id = uuid(ctx.params.id!);
    await ownPatient(s.centerId, id);
    const b = await readJson<Record<string, unknown>>(ctx);
    const startDate = date(b.startDate, 'startDate');
    const endDate = b.endDate ? date(b.endDate, 'endDate') : null;
    if (endDate && endDate < startDate) throw new HttpError(400, 'invalid', 'endDate is before startDate');
    if (!Array.isArray(b.daysOfWeek) || b.daysOfWeek.length === 0) {
      throw new HttpError(400, 'invalid', 'choose at least one day');
    }
    const days = [...new Set(b.daysOfWeek.map((d) => int(d, 'day', 0, 6)))].sort();
    if (!Array.isArray(b.items) || b.items.length === 0 || b.items.length > 12) {
      throw new HttpError(400, 'invalid', 'choose 1 to 12 exercises');
    }
    const items = b.items.map((raw, i) => {
      const it = raw as Record<string, unknown>;
      const exerciseId = str(it.exerciseId, `items[${i}].exerciseId`, { min: 1, max: 80 });
      if (!EXERCISE_IDS.has(exerciseId)) throw new HttpError(400, 'invalid', `unknown exercise ${exerciseId}`);
      return {
        exerciseId,
        targetReps: int(it.targetReps, 'targetReps', 1, 50),
        sets: int(it.sets ?? 1, 'sets', 1, 6),
      };
    });

    // Replace, never edit: the previous programme stays attached to the
    // sessions done under it, so the history keeps meaning what it meant.
    const programId = crypto.randomUUID();
    await tx([
      { text: 'update programs set active = false where patient_id = $1 and active', params: [id] },
      {
        text: `insert into programs (id, patient_id, title, start_date, end_date, days_of_week, notes, created_by)
               values ($1, $2, $3, $4, $5, $6::smallint[], $7, $8)`,
        params: [
          programId,
          id,
          optStr(b.title, 'title', 120),
          startDate,
          endDate,
          days,
          optStr(b.notes, 'notes', 1000),
          s.staffId,
        ],
      },
      ...items.map((it, i) => ({
        text: `insert into program_items (program_id, position, exercise_id, target_reps, sets)
               values ($1, $2, $3, $4, $5)`,
        params: [programId, i, it.exerciseId, it.targetReps, it.sets],
      })),
    ]);
    return activeProgram(id);
  });

  // --- patient access ---------------------------------------------------------------

  r.on('POST', '/pro/patients/:id/access', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireStaff(ctx);
    const id = uuid(ctx.params.id!);
    await ownPatient(s.centerId, id);
    const b = await readJson<{ kind?: string }>(ctx);
    const kind = b.kind === 'code' ? 'code' : 'link';
    await q(`update patient_access set revoked_at = now() where patient_id = $1 and kind = $2 and revoked_at is null`, [
      id,
      kind,
    ]);
    // A fresh code can collide with another patient's active one: retry.
    for (let attempt = 0; attempt < 8; attempt++) {
      const secret = kind === 'link' ? newToken() : newCode();
      const hash = kind === 'link' ? sha256(secret) : hashCode(secret);
      try {
        const row = await one<{ expires_at: Date }>(
          `insert into patient_access (patient_id, kind, secret_hash, expires_at)
           values ($1, $2, $3, now() + ($4 || ' days')::interval) returning expires_at`,
          [id, kind, hash, String(kind === 'link' ? LINK_DAYS : CODE_DAYS)],
        );
        const out: AccessIssued = { kind, secret, expiresAt: iso(row!.expires_at) };
        return out;
      } catch (e) {
        if (!String(e).includes('patient_access_secret_idx')) throw e;
      }
    }
    throw new HttpError(503, 'try_again');
  });

  r.on('DELETE', '/pro/patients/:id/access', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireStaff(ctx);
    const id = uuid(ctx.params.id!);
    await ownPatient(s.centerId, id);
    // "Sign out everywhere": revoke links/codes and end every patient session.
    await q(`update patient_access set revoked_at = now() where patient_id = $1 and revoked_at is null`, [id]);
    await endAllSessions(id);
    return { ok: true };
  });

  r.on('PUT', '/pro/patients/:id/credentials', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireStaff(ctx);
    const id = uuid(ctx.params.id!);
    await ownPatient(s.centerId, id);
    const b = await readJson<Record<string, unknown>>(ctx);
    const mail = email(b.email);
    const password = str(b.password, 'password', { min: 6, max: 200 });
    const taken = await one('select 1 from patients where email = $1 and id <> $2', [mail, id]);
    if (taken) throw new HttpError(409, 'email_taken');
    await q('update patients set email = $1, password_hash = $2 where id = $3', [mail, await hashPassword(password), id]);
    return { ok: true };
  });

  // --- sessions & review ---------------------------------------------------------------

  r.on('GET', '/pro/sessions/:id', async (ctx) => {
    const s = await requireStaff(ctx);
    const row = await one<
      SessionRow & {
        first_name: string;
        last_name: string;
        exercises: SessionDetailDto['exercises'];
        schema_version: number;
        app_version: string;
        video_meta: SessionDetailDto['videoMeta'];
        track: SessionDetailDto['skeleton'];
      }
    >(
      `select ${SESSION_COLS}, s.exercises, s.schema_version, s.app_version, s.video_meta,
              p.first_name, p.last_name, sk.track
         from sessions s join patients p on p.id = s.patient_id
         left join session_skeletons sk on sk.session_id = s.id
         ${SESSION_JOINS}
        where s.id = $1 and s.center_id = $2`,
      [ctx.params.id, s.centerId],
    );
    if (!row) throw new HttpError(404, 'not_found');
    const dto: SessionDetailDto = {
      ...toSummary(row, true),
      patientId: row.patient_id,
      patientName: fullName(row.first_name, row.last_name),
      exercises: row.exercises,
      skeleton: row.track,
      videoMeta: row.video_meta,
      schemaVersion: row.schema_version,
      appVersion: row.app_version,
    };
    return dto;
  });

  r.on('PUT', '/pro/sessions/:id/review', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireStaff(ctx);
    const exists = await one('select 1 from sessions where id = $1 and center_id = $2', [ctx.params.id, s.centerId]);
    if (!exists) throw new HttpError(404, 'not_found');
    const b = await readJson<ReviewBody>(ctx);
    const status = ['good', 'watch', 'adjust'].includes(b.status) ? b.status : null;
    if (!status) throw new HttpError(400, 'invalid', 'status');
    await q(
      `insert into reviews (session_id, staff_id, rating, status, comment_patient, note_internal)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (session_id) do update set staff_id = excluded.staff_id, rating = excluded.rating,
         status = excluded.status, comment_patient = excluded.comment_patient,
         note_internal = excluded.note_internal, updated_at = now()`,
      [
        ctx.params.id,
        s.staffId,
        int(b.rating, 'rating', 1, 5),
        status,
        optStr(b.commentPatient, 'commentPatient', 1000),
        optStr(b.noteInternal, 'noteInternal', 2000),
      ],
    );
    const row = await one<SessionRow>(`select ${SESSION_COLS} from sessions s ${SESSION_JOINS} where s.id = $1`, [
      ctx.params.id,
    ]);
    return toReview(row!, true);
  });

  /** A short-lived signed link to the consented camera video (private store). */
  r.on('GET', '/pro/sessions/:id/video', async (ctx) => {
    const s = await requireStaff(ctx);
    const row = await one<{ video_pathname: string | null }>(
      'select video_pathname from sessions where id = $1 and center_id = $2',
      [ctx.params.id, s.centerId],
    );
    if (!row?.video_pathname) throw new HttpError(404, 'not_found');
    const validUntil = Date.now() + 30 * 60_000;
    const signed = await issueSignedToken({ pathname: row.video_pathname, operations: ['get'], validUntil });
    const { presignedUrl } = await presignUrl(signed, {
      operation: 'get',
      access: 'private',
      pathname: row.video_pathname,
      validUntil,
    });
    return { url: presignedUrl, expiresAt: new Date(validUntil).toISOString() };
  });
}

// --- helpers --------------------------------------------------------------------

interface PatientRow {
  id: string;
  first_name: string;
  last_name: string;
  birth_year: number | null;
  area: string;
  condition_note: string;
  locale: string;
  email: string | null;
  has_password: boolean;
  status: 'active' | 'paused' | 'archived';
  created_at: Date;
  consent_at: Date | null;
  consent_version: string | null;
}

/** A patient of this centre, or 404 — never leaks another centre's patient. */
export async function ownPatient(centerId: string, id: string): Promise<PatientRow> {
  const p = await one<PatientRow>(
    `select id, first_name, last_name, birth_year, area, condition_note, locale, email,
            (password_hash is not null) as has_password, status, created_at, consent_at, consent_version
       from patients where id = $1 and center_id = $2`,
    [id, centerId],
  );
  if (!p) throw new HttpError(404, 'not_found');
  return p;
}

export async function staffMe(staffId: string): Promise<StaffMeDto> {
  const row = await one<{
    id: string;
    name: string;
    email: string;
    role: 'owner' | 'physio';
    must_change_password: boolean;
    center_id: string;
    center_name: string;
  }>(
    `select s.id, s.name, s.email, s.role, s.must_change_password, c.id as center_id, c.name as center_name
       from staff s join centers c on c.id = s.center_id where s.id = $1`,
    [staffId],
  );
  if (!row) throw new HttpError(401, 'unauthenticated');
  return {
    staff: { id: row.id, name: row.name, email: row.email, role: row.role, mustChangePassword: row.must_change_password },
    center: { id: row.center_id, name: row.center_name },
  };
}

export function fullName(first: string, last: string): string {
  return `${first} ${last}`.trim();
}

export type { Ctx };
