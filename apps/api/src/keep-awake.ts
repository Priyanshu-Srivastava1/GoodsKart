import { Logger } from '@nestjs/common';

const EVERY_MS = 10 * 60_000;

/**
 * Render's free plan puts the API to sleep after 15 minutes without a visit, and the next visitor then waits about
 * a minute. While it runs, the API visits its own public address every 10 minutes. The address it uses does not touch
 * the database, so the free Neon database can still sleep. RENDER_EXTERNAL_URL is set by Render; elsewhere this does nothing.
 */
export function keepAwake(url = process.env.RENDER_EXTERNAL_URL, everyMs = EVERY_MS): NodeJS.Timeout | null {
  if (!url || process.env.KEEP_AWAKE === 'false') return null;
  const log = new Logger('KeepAwake');
  const target = `${url.replace(/\/+$/, '')}/api/v1/health/live`;
  const timer = setInterval(() => {
    fetch(target, { signal: AbortSignal.timeout(30_000) })
      .then((r) => (r.ok ? undefined : log.warn(`Self-visit answered ${r.status}`)))
      .catch((e: Error) => log.warn(`Self-visit failed: ${e.message}`));
  }, everyMs);
  timer.unref();
  return timer;
}
