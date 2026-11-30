/**
 * Applies schema.sql to the database in DATABASE_URL.
 *
 *   node --env-file=.env.local server/migrate.mjs
 *
 * The schema is idempotent (create … if not exists), so this is safe to run
 * before every deploy.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set (run with --env-file=.env.local)');
  process.exit(1);
}

const sql = neon(url);
const here = dirname(fileURLToPath(import.meta.url));
const text = await readFile(join(here, 'schema.sql'), 'utf8');

// The schema has no function bodies, so splitting on ";" at line end is safe.
const statements = text
  .split(/;\s*$/m)
  .map((s) => s.replace(/--.*$/gm, '').trim())
  .filter(Boolean);

for (const stmt of statements) {
  await sql.query(stmt);
}
console.log(`✓ schema applied (${statements.length} statements)`);
