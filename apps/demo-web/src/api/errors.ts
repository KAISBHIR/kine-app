/**
 * Reports uncaught errors to /api/client-errors, anonymously: message, stack,
 * page path and app version — never the URL hash (it can hold a sign-in
 * token), never patient data. Deduplicated and capped per page load, so a
 * crash loop sends a handful of reports, not thousands.
 */
const MAX_REPORTS = 5;
let reporter: ((message: string, stack: string) => void) | null = null;

/** Reports an error that was caught (and shown) but is still a bug. */
export function reportError(e: unknown): void {
  const err = e as Error | undefined;
  reporter?.(String(err?.message ?? e), String(err?.stack ?? ''));
}

export function installErrorReporting(app: 'patient' | 'pro', appVersion: string): void {
  const sent = new Set<string>();
  const report = (message: string, stack: string) => {
    const sig = `${message}|${stack.split('\n')[1] ?? ''}`;
    if (sent.has(sig) || sent.size >= MAX_REPORTS) return;
    sent.add(sig);
    const body = JSON.stringify({ app, message, stack, path: location.pathname, appVersion });
    try {
      // keepalive: the report survives the page being closed right after a crash.
      void fetch('/api/client-errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Kine': '1' },
        body,
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      // Reporting must never cause an error of its own.
    }
  };
  reporter = report;
  window.addEventListener('error', (e) => {
    const err = e.error as Error | undefined;
    report(String(err?.message ?? e.message ?? 'error'), String(err?.stack ?? `${e.filename}:${e.lineno}`));
  });
  window.addEventListener('unhandledrejection', (e) => {
    const err = e.reason as Error | undefined;
    // Network failures are expected offline; they are not bugs.
    if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'offline') return;
    report(String(err?.message ?? err ?? 'unhandled rejection'), String(err?.stack ?? ''));
  });
}
