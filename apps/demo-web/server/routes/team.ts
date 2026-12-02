import { del, list } from '@vercel/blob';
import type { PatientExportDto, SessionDetailDto, StaffMeDto, TeamMemberDto } from '../../src/api/types';
import {
  endAllSessions,
  guardAttempts,
  hashPassword,
  hashRecoveryKey,
  newRecoveryKey,
  recordFailure,
  requireAppHeader,
  requireOwner,
  requireStaff,
  startSession,
  verifyPassword,
} from '../auth';
import { iso, one, q } from '../db';
import { email, HttpError, readJson, str, uuid, type Router } from '../http';
import { ownPatient, staffMe } from './pro';

export function teamRoutes(r: Router): void {
  // --- passwords --------------------------------------------------------------

  /**
   * Forgotten password, no email needed: email + the recovery key shown when
   * the centre was created. The key is single-use — a new one is returned —
   * and every other session of that account is ended.
   */
  r.on('POST', '/staff/recover', async (ctx) => {
    requireAppHeader(ctx);
    const b = await readJson<Record<string, unknown>>(ctx);
    const mail = email(b.email);
    const key = str(b.recoveryKey, 'recoveryKey', { min: 16, max: 40 });
    const password = str(b.newPassword, 'newPassword', { min: 8, max: 200 });
    const guard = `recover:${ctx.ip}`;
    await guardAttempts(guard, 5);
    const s = await one<{ id: string; center_id: string; recovery_hash: string | null }>(
      'select id, center_id, recovery_hash from staff where email = $1',
      [mail],
    );
    if (!s || !s.recovery_hash || s.recovery_hash !== hashRecoveryKey(key)) {
      await recordFailure(guard);
      throw new HttpError(401, 'bad_recovery');
    }
    const next = newRecoveryKey();
    await q('update staff set password_hash = $1, recovery_hash = $2, must_change_password = false where id = $3', [
      await hashPassword(password),
      hashRecoveryKey(next),
      s.id,
    ]);
    await endAllSessions(s.id);
    await startSession(ctx, 'staff', s.id, s.center_id);
    const me: StaffMeDto = { ...(await staffMe(s.id)), recoveryKey: next };
    return me;
  });

  r.on('POST', '/staff/password', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireStaff(ctx, { allowPasswordChange: true });
    const b = await readJson<Record<string, unknown>>(ctx);
    const current = str(b.currentPassword, 'currentPassword', { min: 1, max: 200 });
    const next = str(b.newPassword, 'newPassword', { min: 8, max: 200 });
    const row = await one<{ password_hash: string }>('select password_hash from staff where id = $1', [s.staffId]);
    if (!row || !(await verifyPassword(current, row.password_hash))) {
      await recordFailure(`pw:${ctx.ip}`);
      throw new HttpError(401, 'bad_credentials');
    }
    if (current === next) throw new HttpError(400, 'invalid', 'choose a different password');
    await q('update staff set password_hash = $1, must_change_password = false where id = $2', [
      await hashPassword(next),
      s.staffId,
    ]);
    // Other devices signed in with the old password are signed out.
    await endAllSessions(s.staffId);
    await startSession(ctx, 'staff', s.staffId, s.centerId);
    return staffMe(s.staffId);
  });

  /** A fresh recovery key (the old one stops working). Asks for the password. */
  r.on('POST', '/staff/recovery-key', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireStaff(ctx);
    const b = await readJson<Record<string, unknown>>(ctx);
    const password = str(b.password, 'password', { min: 1, max: 200 });
    const row = await one<{ password_hash: string }>('select password_hash from staff where id = $1', [s.staffId]);
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      await recordFailure(`pw:${ctx.ip}`);
      throw new HttpError(401, 'bad_credentials');
    }
    const key = newRecoveryKey();
    await q('update staff set recovery_hash = $1 where id = $2', [hashRecoveryKey(key), s.staffId]);
    return { recoveryKey: key };
  });

  // --- centre & team (owner) -------------------------------------------------------

  r.on('PATCH', '/pro/center', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireOwner(ctx);
    const b = await readJson<Record<string, unknown>>(ctx);
    await q('update centers set name = $1 where id = $2', [str(b.name, 'name', { min: 2, max: 120 }), s.centerId]);
    return staffMe(s.staffId);
  });

  r.on('GET', '/pro/team', async (ctx) => {
    const s = await requireStaff(ctx);
    const rows = await q<{
      id: string;
      name: string;
      email: string;
      role: 'owner' | 'physio';
      must_change_password: boolean;
      created_at: Date;
      reviews: number;
    }>(
      `select s.id, s.name, s.email, s.role, s.must_change_password, s.created_at,
              (select count(*)::int from reviews r where r.staff_id = s.id) as reviews
         from staff s where s.center_id = $1 order by s.role desc, s.created_at`,
      [s.centerId],
    );
    return rows.map(
      (m): TeamMemberDto => ({
        id: m.id,
        name: m.name,
        email: m.email,
        role: m.role,
        mustChangePassword: m.must_change_password,
        createdAt: iso(m.created_at),
        reviews: m.reviews,
      }),
    );
  });

  /** A colleague, with a temporary password to replace at first sign-in. */
  r.on('POST', '/pro/team', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireOwner(ctx);
    const b = await readJson<Record<string, unknown>>(ctx);
    const name = str(b.name, 'name', { min: 2, max: 120 });
    const mail = email(b.email);
    const temp = str(b.password, 'password', { min: 8, max: 200 });
    if (await one('select 1 from staff where email = $1', [mail])) throw new HttpError(409, 'email_taken');
    const row = await one<{ id: string }>(
      `insert into staff (center_id, email, name, password_hash, role, must_change_password, created_by)
       values ($1, $2, $3, $4, 'physio', true, $5) returning id`,
      [s.centerId, mail, name, await hashPassword(temp), s.staffId],
    );
    return { id: row!.id };
  });

  r.on('DELETE', '/pro/team/:id', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireOwner(ctx);
    const id = uuid(ctx.params.id!);
    if (id === s.staffId) throw new HttpError(400, 'invalid', 'you cannot remove yourself');
    // Their reviews stay (attributed to nobody): the clinical record is kept.
    const gone = await one('delete from staff where id = $1 and center_id = $2 and role <> $3 returning id', [
      id,
      s.centerId,
      'owner',
    ]);
    if (!gone) throw new HttpError(404, 'not_found');
    await endAllSessions(id);
    return { ok: true };
  });

  // --- patient data rights (owner) --------------------------------------------------

  /** Everything held about one patient, as one JSON file (right of access). */
  r.on('GET', '/pro/patients/:id/export', async (ctx) => {
    const s = await requireOwner(ctx);
    const id = uuid(ctx.params.id!);
    const p = await ownPatient(s.centerId, id);
    const center = await one<{ name: string }>('select name from centers where id = $1', [s.centerId]);
    const programs = await q<{
      id: string;
      title: string;
      start_date: string;
      end_date: string | null;
      days_of_week: number[];
      notes: string;
      active: boolean;
      created_at: Date;
    }>(
      `select id, title, start_date::text as start_date, end_date::text as end_date, days_of_week, notes, active, created_at
         from programs where patient_id = $1 order by created_at`,
      [id],
    );
    const items = await q<{ program_id: string; exercise_id: string; target_reps: number; sets: number }>(
      `select i.program_id, i.exercise_id, i.target_reps, i.sets from program_items i
         join programs pr on pr.id = i.program_id where pr.patient_id = $1 order by i.position`,
      [id],
    );
    const sessions = await q<{
      id: string;
      local_date: string;
      started_at: Date;
      ended_at: Date;
      totals: SessionDetailDto['totals'];
      exercises: SessionDetailDto['exercises'];
      schema_version: number;
      app_version: string;
      video_meta: SessionDetailDto['videoMeta'];
      video_pathname: string | null;
      track: SessionDetailDto['skeleton'];
      rating: number | null;
      status: 'good' | 'watch' | 'adjust' | null;
      comment_patient: string | null;
      note_internal: string | null;
      r_updated: Date | null;
      staff_name: string | null;
    }>(
      `select s.id, s.local_date::text as local_date, s.started_at, s.ended_at, s.totals, s.exercises,
              s.schema_version, s.app_version, s.video_meta, s.video_pathname, sk.track,
              r.rating, r.status, r.comment_patient, r.note_internal, r.updated_at as r_updated, st.name as staff_name
         from sessions s
         left join session_skeletons sk on sk.session_id = s.id
         left join reviews r on r.session_id = s.id
         left join staff st on st.id = r.staff_id
        where s.patient_id = $1 order by s.started_at`,
      [id],
    );
    const name = `${p.first_name} ${p.last_name}`.trim();
    const dto: PatientExportDto = {
      exportedAt: new Date().toISOString(),
      center: center?.name ?? '',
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
        consentAt: p.consent_at ? iso(p.consent_at) : null,
      },
      programs: programs.map((pr) => ({
        id: pr.id,
        title: pr.title,
        startDate: pr.start_date,
        endDate: pr.end_date,
        daysOfWeek: pr.days_of_week.map(Number),
        notes: pr.notes,
        active: pr.active,
        createdAt: iso(pr.created_at),
        items: items
          .filter((i) => i.program_id === pr.id)
          .map((i) => ({ exerciseId: i.exercise_id, targetReps: i.target_reps, sets: i.sets })),
      })),
      sessions: sessions.map((x) => ({
        id: x.id,
        patientId: id,
        patientName: name,
        localDate: x.local_date,
        startedAt: iso(x.started_at),
        endedAt: iso(x.ended_at),
        totals: x.totals,
        hasVideo: x.video_pathname !== null,
        exercises: x.exercises,
        skeleton: x.track,
        videoMeta: x.video_meta,
        schemaVersion: x.schema_version,
        appVersion: x.app_version,
        review:
          x.rating !== null && x.status !== null
            ? {
                rating: x.rating,
                status: x.status,
                commentPatient: x.comment_patient ?? '',
                noteInternal: x.note_internal ?? '',
                staffName: x.staff_name,
                updatedAt: iso(x.r_updated),
              }
            : null,
      })),
    };
    return dto;
  });

  /**
   * Erases a patient for good (right to erasure): consented videos in
   * storage first, then every row (sessions, skeletons, reviews, programmes,
   * access, sign-ins cascade). The server checks the typed name too.
   */
  r.on('DELETE', '/pro/patients/:id', async (ctx) => {
    requireAppHeader(ctx);
    const s = await requireOwner(ctx);
    const id = uuid(ctx.params.id!);
    const p = await ownPatient(s.centerId, id);
    const b = await readJson<{ confirmName?: unknown }>(ctx);
    const typed = typeof b.confirmName === 'string' ? b.confirmName.trim().toLowerCase() : '';
    if (typed !== p.first_name.trim().toLowerCase()) throw new HttpError(400, 'invalid', 'confirmation name does not match');

    const prefix = `videos/${id}/`;
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor, limit: 1000 });
      if (page.blobs.length) await del(page.blobs.map((x) => x.url));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);

    await endAllSessions(id);
    await q('delete from patients where id = $1 and center_id = $2', [id, s.centerId]);
    return { ok: true };
  });
}
