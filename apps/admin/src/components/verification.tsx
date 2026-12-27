'use client';

import {
  formatIndianPhone,
  hasRcEvidence,
  PARIVAHAN_SOURCE,
  registryCheckLabel,
  registrySourceLabel,
  truckTypeLabel,
  verificationActionLabel,
  verificationStatusLabel,
  type AdminVehicleReviewRow,
  type DocumentRecord,
  type LicenceRegistryDetails,
  type RegistryCheck,
  type VehicleRegistryDetails,
  type VerificationAction,
  type VerificationLogEntry,
  type VerificationStatus,
} from '@goodskart/shared-types';
import { Check, ExternalLink, Truck, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { formatDate } from '@/components/bookings';
import { ParivahanCheck } from '@/components/parivahan-check';
import { Badge, Button, type Tone } from '@/components/ui';
import { api, fetchProtectedFile } from '@/lib/api';

export const statusTone: Record<VerificationStatus, Tone> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red' };
export const registryTone: Record<RegistryCheck, Tone> = { NOT_CHECKED: 'gray', MATCHED: 'green', NOT_FOUND: 'red', MISMATCH: 'red', UNAVAILABLE: 'amber' };
export const actionTone: Record<VerificationAction, Tone> = {
  CONSENT_GIVEN: 'sky',
  CHECK_STARTED: 'sky',
  CHECK_RESULT: 'violet',
  DOCUMENT_UPLOADED: 'blue',
  ADMIN_APPROVED: 'green',
  ADMIN_REJECTED: 'red',
  DETAILS_CORRECTED: 'amber',
  AUTO_APPROVED: 'green',
};

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
export const dateTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function RegistryBadge({ check, source }: { check: RegistryCheck; source?: string | null }) {
  // What an admin typed is not a record the government sent us, so it never says "Record found".
  const byHand = check === 'MATCHED' && source === PARIVAHAN_SOURCE;
  const label = check === 'UNAVAILABLE' ? 'No online check (manual)' : byHand ? 'Checked by hand' : registryCheckLabel[check];
  return (
    <Badge tone={byHand ? 'blue' : registryTone[check]} dot>
      {label}
      {check === 'MATCHED' && source ? ` · ${registrySourceLabel(source)}` : ''}
    </Badge>
  );
}

/** Opens a protected document file in a new tab (bearer token, so via blob URL). */
export function ViewFileButton({ doc }: { doc: DocumentRecord }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const view = async () => {
    setErr(null);
    const tab = window.open('', '_blank');
    setBusy(true);
    try {
      const url = await fetchProtectedFile(api.admin.documentFilePath(doc.id));
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (e) {
      tab?.close();
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-col">
      <Button variant="secondary" className="h-9 px-3" loading={busy} onClick={view}>
        <ExternalLink className="size-4" /> View
      </Button>
      {err ? <span className="text-xs text-danger">{err}</span> : null}
    </span>
  );
}

const yesNo = (v: boolean | null | undefined) => (v == null ? null : v ? 'Yes' : 'No');

/** Government record fields as stored (only the whitelisted ones). Missing = the source did not provide it. */
export function RecordFields({ details, source }: { details: VehicleRegistryDetails | LicenceRegistryDetails; source: string | null }) {
  const all: [string, string | null][] =
    'registrationNumber' in details
      ? [
          ['Owner is the driver', yesNo(details.fullNameMatches)],
          ['Registration date', details.registrationDate],
          ['Class', details.vehicleClass],
          ['Category', details.vehicleCategory],
          ['Maker / model', [details.manufacturer, details.model].filter(Boolean).join(' ') || null],
          ['Fuel', details.fuelType],
          ['RC status', details.registrationStatus],
          ['Insurance till', details.insuranceValidUpto],
          ['Fitness till', details.fitnessValidUpto],
          ['Permit', details.permitType ? `${details.permitType}${details.permitValidUpto ? ` till ${details.permitValidUpto}` : ''}` : null],
        ]
      : [
          ['Status', details.status],
          ['Valid from', details.validFrom],
          ['Valid till', details.validUpto],
          ['Transport valid till', details.transportValidUpto],
          ['Classes', details.classes.map((c) => c.code).join(', ') || null],
          ['Issued by', details.issuingAuthority],
          ['Name matches account', yesNo(details.nameMatches)],
        ];
  // A check by hand has only the fields the admin typed.
  const rows = source === PARIVAHAN_SOURCE ? all.filter(([, v]) => v) : all;
  const today = new Date().toISOString().slice(0, 10);
  // Only validity dates can be "expired"; a registration or issue date in the past is normal.
  const validity = new Set(['Insurance till', 'Fitness till', 'Valid till', 'Transport valid till']);
  if (!rows.length) return <p className="text-sm text-muted">An admin marked this as matching, without the status or dates. Check it on Parivahan again.</p>;
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
      {rows.map(([k, v]) => {
        const expired = validity.has(k) && !!v && v < today;
        return (
          <div key={k}>
            <dt className="text-xs font-semibold uppercase tracking-wide text-subtle">{k}</dt>
            <dd className={expired ? 'font-medium text-danger' : 'font-medium'}>
              {v ?? <span className="text-subtle">Not provided by source</span>}
              {expired ? ' (expired)' : ''}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** One truck in the queue: driver, record check, RC files and the decision. */
export function VehicleReviewCard({ row, onChanged, selected, onSelect }: { row: AdminVehicleReviewRow; onChanged: () => Promise<void>; selected?: boolean; onSelect?: (on: boolean) => void }) {
  const { vehicle: v, driver: d } = row;
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const hasEvidence = hasRcEvidence(v, row.rcDocuments);

  const decide = async (status: 'APPROVED' | 'REJECTED') => {
    if (status === 'REJECTED' && note.trim().length < 3) return setErr('Write the reason. The driver sees it in the app.');
    setErr(null);
    setBusy(status);
    try {
      await api.admin.reviewVehicle(v.id, { status, note: status === 'REJECTED' ? note.trim() : undefined });
      setRejecting(false);
      setNote('');
      await onChanged();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="space-y-4 px-6 py-5">
      <div className="flex flex-wrap items-start gap-4">
        {onSelect ? <input type="checkbox" aria-label={`Select ${v.registrationNumber}`} checked={!!selected} onChange={(e) => onSelect(e.target.checked)} className="mt-3 size-5 accent-primary" /> : null}
        <div className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <Truck className="size-5" />
        </div>
        <div className="min-w-[220px] flex-1">
          <p className="font-mono text-[15px] font-semibold tracking-wide">{v.registrationNumber}</p>
          <p className="text-sm text-muted">
            {truckTypeLabel[v.truckType]} · {v.capacityTonnes} T{v.make ? ` · ${v.make} ${v.model ?? ''}` : ''} · added {formatDate(v.createdAt)}
          </p>
          <p className="mt-1 text-sm">
            <Link href={`/users?id=${d.userId}`} className="font-semibold text-primary hover:underline">
              {d.name || 'Unnamed driver'}
            </Link>
            <span className="text-muted"> · {d.phone ? formatIndianPhone(d.phone) : ''}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={statusTone[v.status]} dot>{verificationStatusLabel[v.status]}</Badge>
          <RegistryBadge check={v.registryCheck} source={v.registrySource} />
        </div>
      </div>

      {v.registryCheck === 'MATCHED' && v.registryDetails ? (
        <div className="rounded-xl bg-canvas p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-subtle">{v.registrySource === PARIVAHAN_SOURCE ? 'Copied from Parivahan by an admin' : 'Government record'}{v.registryCheckedAt ? ` · checked ${dateTime(v.registryCheckedAt)}` : ''}</p>
          <RecordFields details={v.registryDetails} source={v.registrySource} />
        </div>
      ) : row.lastCheck?.detail ? (
        <p className="rounded-xl bg-canvas px-4 py-3 text-sm text-muted">Last check: {row.lastCheck.detail}</p>
      ) : null}

      {row.autoReasons.length ? (
        <div className="rounded-xl bg-warning-soft px-4 py-3 text-sm">
          <p className="font-semibold">Needs your check</p>
          <ul className="list-disc pl-5">
            {row.autoReasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-subtle">RC uploads</p>
        {row.rcDocuments.length === 0 ? (
          <p className="text-sm text-muted">No RC uploaded yet.</p>
        ) : (
          <ul className="space-y-2">
            {row.rcDocuments.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="min-w-[160px] flex-1 truncate">{doc.fileName} · {formatDate(doc.createdAt)}</span>
                <Badge tone={statusTone[doc.status]} dot>{verificationStatusLabel[doc.status]}</Badge>
                <ViewFileButton doc={doc} />
                {doc.reviewNote ? <span className="w-full text-xs text-danger">{doc.reviewNote}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ParivahanCheck
        key={`${v.registrationNumber}-${v.registryCheckedAt ?? ''}`}
        kind="VEHICLE_RC"
        number={v.registrationNumber}
        check={v.registryCheck}
        source={v.registrySource}
        save={(b) => api.admin.recordVehicleCheck(v.id, { registrationNumber: v.registrationNumber, result: b.result, registrationStatus: b.status, insuranceValidUpto: b.date1, fitnessValidUpto: b.date2, note: b.note })}
        onSaved={onChanged}
      />

      {v.status === 'REJECTED' && v.reviewNote ? <p className="text-sm text-danger">Rejected: {v.reviewNote}{v.reviewedAt ? ` (${formatDate(v.reviewedAt)})` : ''}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        {v.status !== 'APPROVED' ? (
          <Button className="h-10" loading={busy === 'APPROVED'} disabled={!hasEvidence} onClick={() => decide('APPROVED')} title={hasEvidence ? undefined : 'Needs an RC upload'}>
            <Check className="size-4" /> Approve truck
          </Button>
        ) : null}
        {v.status !== 'REJECTED' && !rejecting ? (
          <Button variant="secondary" className="h-10" onClick={() => setRejecting(true)}>
            <X className="size-4" /> Reject
          </Button>
        ) : null}
        {!hasEvidence && v.status !== 'APPROVED' ? <span className="text-sm text-muted">Approval needs an RC upload, or a record the driver shared from DigiLocker.</span> : null}
      </div>
      {rejecting ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Reason, e.g. RC number does not match the truck number"
            className="h-10 flex-1 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
          />
          <Button variant="dark" className="h-10" loading={busy === 'REJECTED'} onClick={() => decide('REJECTED')}>
            Reject truck
          </Button>
          <Button variant="ghost" className="h-10" onClick={() => setRejecting(false)}>
            Cancel
          </Button>
        </div>
      ) : null}
      {err ? <p className="text-sm text-danger">{err}</p> : null}
    </li>
  );
}

/** Audit trail rows (used on the Verification page and the user detail page). */
export function HistoryList({ items, showUser }: { items: (VerificationLogEntry & { user?: { id: string; name: string; phone: string | null } })[]; showUser?: boolean }) {
  return (
    <ul className="divide-y divide-line border-t border-line">
      {items.map((e) => (
        <li key={e.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-6 py-3 text-sm">
          <span className="w-28 shrink-0 text-xs text-muted tabular-nums">{dateTime(e.createdAt)}</span>
          <span className="w-40 shrink-0">
            <Badge tone={actionTone[e.action]}>{verificationActionLabel[e.action]}</Badge>
          </span>
          <span className="min-w-[200px] flex-1">
            <span className="font-mono text-[13px] font-semibold">{e.subject}</span>
            <span className="text-muted"> · {e.kind === 'VEHICLE_RC' ? 'Truck RC' : 'Licence'}</span>
            {e.result ? <> · <RegistryBadge check={e.result} source={e.provider} /></> : null}
            {e.provider && e.result !== 'MATCHED' ? <span className="text-muted"> · via {registrySourceLabel(e.provider)}</span> : null}
            {e.detail ? <span className="block text-muted">{e.detail}</span> : null}
            {e.fields.length ? <span className="block text-xs text-subtle">Stored: {e.fields.join(', ')}</span> : null}
          </span>
          <span className="w-44 shrink-0 text-right text-muted">
            {showUser && e.user ? (
              <Link href={`/users?id=${e.user.id}`} className="font-semibold text-primary hover:underline">
                {e.user.name || 'Unnamed'}
              </Link>
            ) : null}
            {e.actorName ? <span className="block text-xs">by {e.actorName}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
