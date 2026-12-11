import { Logger } from '@nestjs/common';
import { config } from '../../../config/config';
import { DigiLockerProvider } from './digilocker.provider';
import type { VerificationProvider } from './provider';

export * from './provider';

/**
 * The configured provider, or null ("none", unknown, or credentials missing).
 * To add a licensed aggregator: implement VerificationProvider with mode "direct" and add it here.
 */
export function createProvider(): VerificationProvider | null {
  const id = config.verification.provider;
  const log = new Logger('Verification');
  if (!id || id === 'none') return null;
  const all: Record<string, () => VerificationProvider> = { digilocker: () => new DigiLockerProvider() };
  const make = all[id];
  if (!make) {
    log.warn(`VERIFICATION_PROVIDER="${id}" is not known. Record checks stay off; documents go to manual review.`);
    return null;
  }
  const p = make();
  if (!p.isConfigured()) {
    log.warn(`VERIFICATION_PROVIDER="${id}" is missing credentials. Record checks stay off; documents go to manual review.`);
    return null;
  }
  log.log(`Record checks via ${p.label} (${p.mode}).`);
  return p;
}
