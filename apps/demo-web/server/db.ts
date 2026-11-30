import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

let client: NeonQueryFunction<false, false> | null = null;

/**
 * Neon over HTTP: one round trip per query, no connection pool to manage in a
 * serverless function. `q` runs one parameterised statement and returns rows.
 */
export function db(): NeonQueryFunction<false, false> {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    client = neon(url);
  }
  return client;
}

export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await db().query(text, params)) as T[];
}

export async function one<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

/** Several statements in one transaction (all or nothing). */
export async function tx(statements: Array<{ text: string; params?: unknown[] }>): Promise<unknown[][]> {
  const sql = db();
  return (await sql.transaction(statements.map((s) => sql.query(s.text, s.params ?? [])))) as unknown[][];
}

/** Instants out of the driver are Dates; the API speaks ISO strings. */
export function iso(v: unknown): string {
  return v instanceof Date ? v.toISOString() : String(v);
}
