/**
 * Removes everything created by the automated tests (staff emails ending in
 * @example.test): their centres — patients, sessions, reviews, access cascade
 * — their consented-video blobs, and the sign-up rate-limit counters.
 *
 *   node --env-file=.env.local server/cleanup-test.mjs
 *
 * Dev and tests share the production database: run this after every test run.
 */
import { neon } from '@neondatabase/serverless';
import { del, list } from '@vercel/blob';

const sql = neon(process.env.DATABASE_URL);

const patients = await sql.query(
  `select p.id from patients p join staff s on s.center_id = p.center_id
    where s.email like '%@example.test'`,
);
let blobs = 0;
for (const { id } of patients) {
  let cursor;
  do {
    const page = await list({ prefix: `videos/${id}/`, cursor, limit: 1000 });
    if (page.blobs.length) await del(page.blobs.map((b) => b.url));
    blobs += page.blobs.length;
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}
const centres = await sql.query(
  `delete from centers c where exists (select 1 from staff s where s.center_id = c.id and s.email like '%@example.test')
   returning c.id`,
);
await sql.query(`delete from login_attempts where key like 'signup:%' or key like 'recover:%' or key like 'err:%'`);
await sql.query(`delete from client_errors where message = 'smoke test error'`);
const left = await sql.query('select (select count(*)::int from centers) as centres, (select count(*)::int from sessions) as sessions');
console.log(`✓ removed ${centres.length} test centre(s), ${blobs} video(s); remaining:`, left[0]);
