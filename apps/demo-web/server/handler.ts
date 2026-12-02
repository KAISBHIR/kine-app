import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError, parseCookies, Router, sendJson, type Ctx } from './http';
import { patientRoutes } from './routes/patient';
import { proRoutes } from './routes/pro';
import { teamRoutes } from './routes/team';
import { opsRoutes } from './routes/ops';

const router = new Router();
proRoutes(router);
teamRoutes(router);
opsRoutes(router);
patientRoutes(router);

/**
 * The whole API is one function: one cold start, shared code, one place for
 * auth and errors. Paths arrive as /api/<route>; on Vercel the route also
 * travels in `__path` because of the rewrite.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const rewritten = url.searchParams.get('__path');
  const path = (rewritten !== null ? `/${rewritten}` : url.pathname.replace(/^\/api/, '')) || '/';
  url.searchParams.delete('__path');
  const method = (req.method ?? 'GET').toUpperCase();

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const hit = router.match(method, path);
  if (!hit) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim();
  const ctx: Ctx = {
    req,
    res,
    method,
    path,
    query: url.searchParams,
    params: hit.params,
    cookies: parseCookies(req.headers.cookie),
    ip: forwarded || req.socket?.remoteAddress || 'unknown',
    secure: req.headers['x-forwarded-proto'] === 'https',
  };

  try {
    const body = await hit.handler(ctx);
    if (!res.headersSent) sendJson(res, 200, body ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) {
      sendJson(res, e.status, { error: e.code, message: e.message });
      return;
    }
    console.error(`[api] ${method} ${path}`, e);
    sendJson(res, 500, { error: 'server_error' });
  }
}
