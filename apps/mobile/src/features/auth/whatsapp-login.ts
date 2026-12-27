import type { PhoneLoginMethod } from '@goodskart/shared-types';
import { api } from '@/lib/api';

export interface WhatsappAttempt {
  phone: string;
  /** Never shown or sent to WhatsApp: it is what lets this browser, and no other, finish the sign-in. */
  secret: string;
  code: string;
  number: string;
  expiresAt: number;
  /** "Forgot password": saved once the number is confirmed. */
  newPassword?: string;
}

const KEY = 'gk.whatsapp-login';
/** Browser only. Kept for this tab, because a phone short of memory reloads the page while WhatsApp is open. */
const store = typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
let active: WhatsappAttempt | undefined;

let method: Promise<PhoneLoginMethod> | undefined;

/** Asked once per visit; asked again after a failure. */
export function phoneLoginMethod(): Promise<PhoneLoginMethod> {
  method ??= api.auth.phoneLogin().then((r) => r.method).catch((e: unknown) => {
    method = undefined;
    throw e;
  });
  return method;
}

export async function startWhatsappLogin(phone: string, newPassword?: string): Promise<WhatsappAttempt> {
  const { expiresInSeconds, ...start } = await api.auth.whatsappStart(phone);
  active = { phone, ...start, expiresAt: Date.now() + expiresInSeconds * 1000, newPassword };
  // A password is never written to storage: after a reload, "forgot password" starts again.
  if (newPassword) store?.removeItem(KEY);
  else store?.setItem(KEY, JSON.stringify(active));
  return active;
}

export function getWhatsappLogin(phone: string): WhatsappAttempt | undefined {
  if (!active) {
    try {
      active = JSON.parse(store?.getItem(KEY) ?? 'null') ?? undefined;
    } catch {
      active = undefined;
    }
  }
  return active?.phone === phone && active.expiresAt > Date.now() ? active : undefined;
}

export function clearWhatsappLogin() {
  active = undefined;
  store?.removeItem(KEY);
}
