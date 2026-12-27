import type { AuthSession } from '@goodskart/shared-types';
import type { T } from '@/i18n';
import { errorMessage } from '@/lib/use-api';

export interface PhoneChallenge {
  phone: string;
  /** Firebase: checks the SMS code and returns the ID token the API accepts. */
  token?: (code?: string) => Promise<string>;
  /** Expo Go (development only): signs in with the API's own test code instead of Firebase. */
  localSignIn?: (code: string, newPassword?: string) => Promise<AuthSession>;
  /** The test code itself, when the development API returns it (OTP_DEV_LOG=true). */
  testCode?: string;
  onAutomaticVerification?: (ready: () => void) => () => void;
}

export const errorCode = (error: unknown) => (error && typeof error === 'object' && 'code' in error ? error.code : undefined);

// Only the active sign-in attempt survives navigation between the two screens.
let active: PhoneChallenge | undefined;

export function setChallenge(challenge?: PhoneChallenge) {
  active = challenge;
}

export function getChallenge(phone: string) {
  return active?.phone === phone ? active : undefined;
}

/** "Forgot password": the password to save once the code is confirmed. Kept in memory only, never in the address bar. */
let pending: { phone: string; password: string } | undefined;

export function setNewPassword(value?: { phone: string; password: string }) {
  pending = value;
}

export function getNewPassword(phone: string) {
  return pending?.phone === phone ? pending.password : undefined;
}

export function phoneError(error: unknown, t: T) {
  const code = errorCode(error);
  switch (code) {
    case 'auth/invalid-verification-code': return t('otpWrong');
    case 'auth/code-expired':
    case 'auth/session-expired': return t('otpExpired');
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded': return t('otpLimited');
    case 'auth/invalid-phone-number': return t('phoneInvalid');
    default: return typeof code === 'string' && code.startsWith('auth/') ? t('otpUnavailable') : errorMessage(error);
  }
}
