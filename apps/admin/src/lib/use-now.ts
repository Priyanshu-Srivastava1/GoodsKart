'use client';

import { useEffect, useState } from 'react';

/**
 * Current time, read only after mount. Reading `new Date()` during render breaks
 * Cache Components prerendering, so time-of-day text renders empty on the server.
 */
export function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  return now;
}

export function greetingFor(now: Date | null) {
  if (!now) return 'Hello';
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
