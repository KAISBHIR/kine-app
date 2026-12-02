import { guardAttempts, recordFailure } from '../auth';
import { one, q } from '../db';
import { readJson, type Router } from '../http';

/**
 * Operations: a health check for uptime monitoring, and anonymous error
 * reports from the apps so a crash on a patient's phone does not go unseen.
 * Reports carry no personal data: message, stack, path (never the URL hash,
 * which may hold a sign-in token), app version and browser.
 */
export function opsRoutes(r: Router): void {
  r.on('GET', '/health', async () => {
    const row = await one<{ ok: number }>('select 1 as ok');
    return { ok: row?.ok === 1, time: new Date().toISOString() };
  });

  r.on('POST', '/client-errors', async (ctx) => {
    // At most 30 reports per device per 15 minutes: a crash loop cannot flood the table.
    const key = `err:${ctx.ip}`;
    await guardAttempts(key, 30);
    const b = await readJson<Record<string, unknown>>(ctx);
    const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
    const app = text(b.app, 20) === 'pro' ? 'pro' : 'patient';
    const message = text(b.message, 500);
    if (!message) return { ok: true };
    await q(
      `insert into client_errors (app, message, stack, path, app_version, user_agent)
       values ($1, $2, $3, $4, $5, $6)`,
      [
        app,
        message,
        text(b.stack, 4000),
        text(b.path, 200).split('#')[0]!.split('?')[0]!,
        text(b.appVersion, 40),
        String(ctx.req.headers['user-agent'] ?? '').slice(0, 300),
      ],
    );
    await recordFailure(key); // counts toward the rate limit
    // Keep a rolling month.
    if (Math.random() < 0.02) await q(`delete from client_errors where created_at < now() - interval '30 days'`);
    return { ok: true };
  });
}
