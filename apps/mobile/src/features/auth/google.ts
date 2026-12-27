import type { T } from '@/i18n';

/** Website only for now: the phone app needs Google's native sign-in, which is not built in yet. */
export const googleAvailable = false;

export async function googleIdToken(_t: T): Promise<string | null> {
  return null;
}
