import { maskLicence, type LicenceRegistryDetails, type VerificationLogEntry } from '@goodskart/shared-types';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';

type Db = Pick<PrismaClient, 'verificationLog'> | Prisma.TransactionClient;

export interface LogInput {
  userId: string;
  kind: 'VEHICLE_RC' | 'DRIVING_LICENCE';
  action: VerificationLogEntry['action'];
  /** Registration number, or licence number (masked here before it is stored). */
  subject: string;
  vehicleId?: string | null;
  documentId?: string | null;
  provider?: string | null;
  result?: VerificationLogEntry['result'];
  detail?: string | null;
  fields?: string[];
  actorId?: string | null;
  ip?: string | null;
}

/** Append one entry to the verification audit trail. */
export function logVerification(db: Db, e: LogInput) {
  return db.verificationLog.create({
    data: {
      userId: e.userId,
      kind: e.kind,
      action: e.action,
      subject: e.kind === 'DRIVING_LICENCE' ? maskLicence(e.subject) : e.subject,
      vehicleId: e.vehicleId ?? null,
      documentId: e.documentId ?? null,
      provider: e.provider ?? null,
      result: e.result ?? null,
      detail: e.detail?.slice(0, 300) ?? null,
      fields: e.fields ?? [],
      actorId: e.actorId ?? null,
      ip: e.ip ?? null,
    },
  });
}

export const logInclude = { actor: { select: { name: true, email: true } } } satisfies Prisma.VerificationLogInclude;

export function toLogEntry(l: Prisma.VerificationLogGetPayload<{ include: typeof logInclude }>): VerificationLogEntry {
  return {
    id: l.id,
    kind: l.kind,
    action: l.action,
    subject: l.subject,
    provider: l.provider,
    result: l.result,
    detail: l.detail,
    fields: l.fields,
    actorName: l.actor ? (l.actor.name ?? l.actor.email ?? 'Admin') : null,
    createdAt: l.createdAt.toISOString(),
  };
}

/** Non-null keys of a details object: what we actually stored. */
export const storedFields = (d: object | null | undefined) =>
  d ? Object.entries(d).filter(([, v]) => v !== null && !(Array.isArray(v) && v.length === 0)).map(([k]) => k) : [];

export type { LicenceRegistryDetails };
