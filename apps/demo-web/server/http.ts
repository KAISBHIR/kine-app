import type { IncomingMessage, ServerResponse } from 'node:http';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

export interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  method: string;
  path: string;
  query: URLSearchParams;
  params: Record<string, string>;
  cookies: Record<string, string>;
  ip: string;
  /** True when served over https (sets Secure on cookies). */
  secure: boolean;
}

type Handler = (ctx: Ctx) => Promise<unknown>;

interface Route {
  method: string;
  parts: string[];
  handler: Handler;
}

/** A tiny path router: '/pro/patients/:id' style patterns. */
export class Router {
  private readonly routes: Route[] = [];

  on(method: string, pattern: string, handler: Handler): void {
    this.routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });
  }

  match(method: string, path: string): { handler: Handler; params: Record<string, string> } | null {
    const segs = path.split('/').filter(Boolean);
    for (const r of this.routes) {
      if (r.method !== method || r.parts.length !== segs.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < segs.length; i++) {
        const p = r.parts[i]!;
        if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(segs[i]!);
        else if (p !== segs[i]) {
          ok = false;
          break;
        }
      }
      if (ok) return { handler: r.handler, params };
    }
    return null;
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function setCookie(
  ctx: Ctx,
  name: string,
  value: string,
  maxAgeSec: number,
): void {
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (ctx.secure) attrs.push('Secure');
  const prev = ctx.res.getHeader('Set-Cookie');
  const list = Array.isArray(prev) ? prev : prev ? [String(prev)] : [];
  ctx.res.setHeader('Set-Cookie', [...list, attrs.join('; ')]);
}

const MAX_BODY = 4 * 1024 * 1024; // the platform caps requests at 4.5 MB

export async function readJson<T>(ctx: Ctx): Promise<T> {
  const type = ctx.req.headers['content-type'] ?? '';
  if (!type.includes('application/json')) throw new HttpError(415, 'json_required');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of ctx.req) {
    const b = chunk as Buffer;
    size += b.length;
    if (size > MAX_BODY) throw new HttpError(413, 'too_large');
    chunks.push(b);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
  } catch {
    throw new HttpError(400, 'bad_json');
  }
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(text);
}

// --- input validation (small, explicit, no library) ------------------------

export function str(v: unknown, field: string, opts: { min?: number; max?: number } = {}): string {
  if (typeof v !== 'string') throw new HttpError(400, 'invalid', `${field} must be text`);
  const s = v.trim();
  if (s.length < (opts.min ?? 0)) throw new HttpError(400, 'invalid', `${field} is required`);
  if (s.length > (opts.max ?? 500)) throw new HttpError(400, 'invalid', `${field} is too long`);
  return s;
}

export function optStr(v: unknown, field: string, max = 2000): string {
  if (v === undefined || v === null) return '';
  return str(v, field, { max });
}

export function int(v: unknown, field: string, min: number, max: number): number {
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) {
    throw new HttpError(400, 'invalid', `${field} must be a whole number ${min}–${max}`);
  }
  return n;
}

export function date(v: unknown, field: string): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    throw new HttpError(400, 'invalid', `${field} must be YYYY-MM-DD`);
  }
  return v;
}

export function email(v: unknown, field = 'email'): string {
  const s = str(v, field, { min: 3, max: 200 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new HttpError(400, 'invalid', `${field} is not an email`);
  return s;
}

export function uuid(v: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(v)) throw new HttpError(404, 'not_found');
  return v;
}
