import type { AuthSession } from '@goodskart/shared-types';
import type { T } from '@/i18n';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/use-api';

export interface PhoneChallenge {
  phone: string;
  /** Firebase: checks the SMS code and returns the ID token the API accepts. */
  token?: (code?: string) => Promise<string>;
  /** Our API sent the code itself: signs in with it, no Firebase involved. */
  serverSignIn?: (code: string, newPassword?: string) => Promise<AuthSession>;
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

/** Our API sends the SMS and checks the code itself. */
export async function requestServerCode(phone: string) {
  const { devCode } = await api.auth.requestOtp(phone);
  setChallenge({ phone, testCode: devCode, serverSignIn: (code, newPassword) => api.auth.verifyOtp(phone, code, newPassword) });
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
    case 'OTP_INVALID':
    case 'auth/invalid-verification-code': return t('otpWrong');
    case 'OTP_EXPIRED':
    case 'OTP_USED':
    case 'OTP_LOCKED':
    case 'auth/code-expired':
    case 'auth/session-expired': return t('otpExpired');
    case 'OTP_RATE_LIMIT':
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded': return t('otpLimited');
    case 'OTP_DAILY_LIMIT': return t('otpDailyLimit');
    case 'OTP_SEND_FAILED': return t('otpNotSent');
    case 'auth/invalid-phone-number': return t('phoneInvalid');
    default: return typeof code === 'string' && code.startsWith('auth/') ? t('otpUnavailable') : errorMessage(error);
  }
}
