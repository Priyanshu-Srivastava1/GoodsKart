import { newPasswordSchema } from '@goodskart/validation';
import type { T } from '@/i18n';

/** The message for a password someone is choosing, or undefined when it is fine. The server checks the same rules. */
export function newPasswordError(password: string, phone: string | null | undefined, t: T) {
  if (password.length < 8) return t('passwordShort');
  if (!newPasswordSchema.safeParse(password).success) return t('passwordWeak');
  if (phone && password.replace(/\D/g, '').endsWith(phone)) return t('passwordWeak');
  return undefined;
}
