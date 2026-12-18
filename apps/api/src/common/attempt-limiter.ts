import { HttpException, HttpStatus } from '@nestjs/common';

interface Window {
  count: number;
  resetAt: number;
}

/**
 * Counts attempts per key in a fixed time window, in memory (the API runs as one process).
 * Count first, then do the work: parallel guesses can't slip past the limit.
 */
export class AttemptLimiter {
  private readonly windows = new Map<string, Window>();

  constructor(
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  /** Counts one attempt. Throws 429 once the key has used up its attempts for this window. */
  hit(key: string, max: number, now = Date.now()) {
    let w = this.windows.get(key);
    if (!w || w.resetAt <= now) {
      if (this.windows.size >= this.maxKeys) this.sweep(now);
      w = { count: 0, resetAt: now + this.windowMs };
      this.windows.set(key, w);
    }
    if (w.count >= max) {
      const minutes = Math.ceil((w.resetAt - now) / 60_000);
      throw new HttpException({ message: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, code: 'TOO_MANY_ATTEMPTS' }, HttpStatus.TOO_MANY_REQUESTS);
    }
    w.count++;
  }

  clear(key: string) {
    this.windows.delete(key);
  }

  private sweep(now: number) {
    for (const [k, w] of this.windows) if (w.resetAt <= now) this.windows.delete(k);
    // Still full (someone is flooding made-up keys): drop the oldest.
    for (const k of this.windows.keys()) {
      if (this.windows.size < this.maxKeys) break;
      this.windows.delete(k);
    }
  }
}
