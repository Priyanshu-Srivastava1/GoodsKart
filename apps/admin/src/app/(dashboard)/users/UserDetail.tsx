'use client';

import {
  documentTypeLabel,
  formatBytes,
  formatIndianPhone,
  truckTypeLabel,
  verificationStatusLabel,
  type AdminUserDetail,
  type DocumentRecord,
  type KycStatus,
  type VerificationStatus,
} from '@goodskart/shared-types';
import { ArrowLeft, Check, ExternalLink, FileText, MapPin, Truck, X } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { formatDate, KycBadge } from '@/components/bookings';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, Skeleton, type Tone } from '@/components/ui';
import { api, fetchProtectedFile } from '@/lib/api';
import { ParivahanCheck } from '@/components/parivahan-check';
import { HistoryList, RecordFields, RegistryBadge } from '@/components/verification';
import { useApi } from '@/lib/use-api';

const docTone: Record<VerificationStatus, Tone> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red' };

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

/** Driver / supplier detail: profile, trucks, addresses, KYC documents and the review actions. */
export function UserDetail() {
  const id = useSearchParams().get('id') ?? '';
  const { data, error, loading, refetch } = useApi(() => (id ? api.admin.user(id) : Promise.reject(new Error('No user selected'))), [id]);

  if (error) return <ErrorState message={error} onRetry={refetch} />;
  if (loading && !data) return <DetailSkeleton />;
  if (!data) return null;
  const { user, driverProfile: dp, supplierProfile: sp } = data;
  const kyc: KycStatus = dp?.kycStatus ?? sp?.kycStatus ?? user.kycStatus;
  const hasProof = dp?.hasProof ?? sp?.hasProof;
  const back = dp ? '/drivers' : '/suppliers';

  return (
    <>
      <Link href={back} className="inline-flex w-fit items-center gap-2 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Back to {dp ? 'drivers' : 'suppliers'}
      </Link>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Avatar name={user.name ?? '?'} />
        <div className="flex-1">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">{sp?.businessName ?? user.name ?? 'Unnamed user'}</h1>
          <p className="text-[15px] text-muted">
            {sp ? `${user.name ?? ''} · ` : ''}
            {user.phone ? formatIndianPhone(user.phone) : user.email} · joined {formatDate(user.createdAt)}
          </p>
        </div>
        <div className="flex gap-2">
          <Badge tone="blue">{dp ? 'Driver' : sp ? 'Supplier' : 'No role yet'}</Badge>
          <KycBadge status={kyc} hasProof={hasProof} />
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="text-[17px] font-semibold">Profile</h2>
            <dl className="mt-4 grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
              <Item label="Name" value={user.name} />
              <Item label="Email" value={user.email} />
              {dp ? (
                <>
                  <Item label="Driving licence" value={dp.licenseNumber} mono />
                  <Item label="Licence valid until" value={dp.licenseExpiry ? formatDate(dp.licenseExpiry) : null} />
                  <Item label="Base" value={`${dp.city}, ${dp.state}`} />
                  <Item label="Trips" value={`${dp.completedTrips}${dp.rating ? ` · ★ ${dp.rating.toFixed(1)}` : ''}`} />
                </>
              ) : null}
              {sp ? (
                <>
                  <Item label="GSTIN" value={sp.gstin} mono />
                  <Item label="Usually ships" value={sp.goodsCategory} />
                  <Item label="City" value={sp.city ? `${sp.city}, ${sp.state}` : null} />
                  <Item label="Bookings" value={String(sp.totalBookings)} />
                </>
              ) : null}
            </dl>
          </Card>

          {dp ? (
            <Card className="overflow-hidden">
              <CardHeader title="Trucks" subtitle="Approve or reject each truck on the Verification page" action={<Link href="/verification" className="text-sm font-semibold text-primary hover:underline">Open queue</Link>} />
              {data.vehicles.length === 0 ? (
                <EmptyState icon={Truck} title="No trucks" message="This driver hasn't added a truck yet." />
              ) : (
                <ul className="divide-y divide-line border-t border-line">
                  {data.vehicles.map((v) => (
                    <li key={v.id} className="flex flex-wrap items-center gap-4 px-6 py-4">
                      <Truck className="size-5 text-muted" />
                      <div className="flex-1">
                        <p className="font-mono text-[13px] font-semibold tracking-wide">{v.registrationNumber}</p>
                        <p className="text-xs text-muted">
                          {truckTypeLabel[v.truckType]} · {v.capacityTonnes} T{v.make ? ` · ${v.make} ${v.model ?? ''}` : ''}
                        </p>
                      </div>
                      {v.isPrimary ? <Badge tone="blue">Primary</Badge> : null}
                      <RegistryBadge check={v.registryCheck} source={v.registrySource} />
                      <Badge tone={docTone[v.status]} dot>{verificationStatusLabel[v.status]}</Badge>
                      {v.status === 'REJECTED' && v.reviewNote ? <p className="w-full pl-9 text-xs text-danger">Rejected: {v.reviewNote}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}

          {sp || data.addresses.length ? (
            <Card className="overflow-hidden">
              <CardHeader title="Addresses" />
              {data.addresses.length === 0 ? (
                <EmptyState icon={MapPin} title="No addresses" message="No saved addresses yet." />
              ) : (
                <ul className="divide-y divide-line border-t border-line">
                  {data.addresses.map((a) => (
                    <li key={a.id} className="flex items-start gap-4 px-6 py-4 text-sm">
                      <MapPin className="mt-0.5 size-5 text-muted" />
                      <div className="flex-1">
                        <p className="font-semibold">{a.label}</p>
                        <p className="text-muted">{[a.line1, a.line2, a.landmark, `${a.city}, ${a.state} ${a.pincode}`].filter(Boolean).join(', ')}</p>
                      </div>
                      {a.isDefault ? <Badge tone="green">Default</Badge> : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}

          <Card className="overflow-hidden">
            <CardHeader title="Documents" subtitle="Open each file before approving it" />
            {data.documents.length === 0 ? (
              <EmptyState icon={FileText} title="No documents uploaded" message="The user uploads documents from Profile > Documents in the app." />
            ) : (
              <ul className="divide-y divide-line border-t border-line">
                {data.documents.map((d) => (
                  <DocumentRow key={d.id} doc={d} onChanged={refetch} />
                ))}
              </ul>
            )}
          </Card>

          {data.licence ? (
            <Card className="overflow-hidden">
              <CardHeader title="Driving licence record check" action={<RegistryBadge check={data.licence.registryCheck} source={data.licence.registrySource} />} />
              <div className="space-y-4 border-t border-line px-6 py-4">
                {data.licence.registryCheck === 'MATCHED' && data.licence.registryDetails ? (
                  <RecordFields details={data.licence.registryDetails} source={data.licence.registrySource} />
                ) : (
                  <p className="text-sm text-muted">
                    {data.licence.registryCheck === 'NOT_CHECKED'
                      ? 'No record check yet. Review the uploaded licence and look the number up on Parivahan.'
                      : 'No matched record. Review the uploaded licence by hand.'}
                  </p>
                )}
                <ParivahanCheck
                  key={`${data.licence.licenceNumber}-${data.licence.registryCheckedAt ?? ''}`}
                  kind="DRIVING_LICENCE"
                  number={data.licence.licenceNumber}
                  check={data.licence.registryCheck}
                  source={data.licence.registrySource}
                  save={(b) => api.admin.recordLicenceCheck(user.id, { licenceNumber: data.licence!.licenceNumber, result: b.result, status: b.status, validUpto: b.date1, transportValidUpto: b.date2, note: b.note })}
                  onSaved={refetch}
                />
              </div>
            </Card>
          ) : null}

          {data.verificationHistory.length ? (
            <Card className="overflow-hidden">
              <CardHeader title="Verification history" subtitle="Last 50 events" />
              <HistoryList items={data.verificationHistory} />
            </Card>
          ) : null}
        </div>

        {dp || sp ? <KycReview userId={user.id} status={kyc} hasProof={hasProof} isDriver={!!dp} note={dp?.kycNote ?? sp?.kycNote ?? null} pendingDocs={data.documents.filter((d) => d.status === 'PENDING').length} onChanged={refetch} /> : null}
      </div>
    </>
  );
}

function Item({ label, value, mono }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-subtle">{label}</dt>
      <dd className={mono ? 'mt-1 font-mono text-[13px] font-semibold tracking-wide' : 'mt-1 font-medium'}>{value || <span className="text-subtle">Not added</span>}</dd>
    </div>
  );
}

function DocumentRow({ doc, onChanged }: { doc: DocumentRecord; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');

  const view = async () => {
    setErr(null);
    // Open the tab synchronously (popup blockers), then point it at the downloaded blob.
    const tab = window.open('', '_blank');
    setBusy('view');
    try {
      const url = await fetchProtectedFile(api.admin.documentFilePath(doc.id));
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (e) {
      tab?.close();
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const review = async (status: 'APPROVED' | 'REJECTED') => {
    if (status === 'REJECTED' && note.trim().length < 3) return setErr('Write a short reason so the user knows what to fix.');
    setErr(null);
    setBusy(status);
    try {
      await api.admin.reviewDocument(doc.id, { status, note: status === 'REJECTED' ? note.trim() : undefined });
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
    <li className="space-y-3 px-6 py-4">
      <div className="flex flex-wrap items-center gap-4">
        <FileText className="size-5 text-muted" />
        <div className="min-w-[220px] flex-1">
          <p className="font-semibold">
            {documentTypeLabel[doc.type]}
            {doc.number ? <span className="ml-2 font-mono text-xs text-muted">{doc.number}</span> : null}
          </p>
          <p className="truncate text-xs text-muted">
            {doc.fileName} · {formatBytes(doc.sizeBytes)} · uploaded {formatDate(doc.createdAt)}
          </p>
          {doc.reviewNote ? <p className="mt-1 text-xs text-danger">{doc.reviewNote}</p> : null}
        </div>
        <Badge tone={docTone[doc.status]} dot>{verificationStatusLabel[doc.status]}</Badge>
        <Button variant="secondary" className="h-9 px-3" loading={busy === 'view'} onClick={view}>
          <ExternalLink className="size-4" /> View
        </Button>
        {doc.status !== 'APPROVED' ? (
          <Button className="h-9 px-3" loading={busy === 'APPROVED'} onClick={() => review('APPROVED')}>
            <Check className="size-4" /> Approve
          </Button>
        ) : null}
        {doc.status !== 'REJECTED' && !rejecting ? (
          <Button variant="secondary" className="h-9 px-3" onClick={() => setRejecting(true)}>
            <X className="size-4" /> Reject
          </Button>
        ) : null}
      </div>
      {rejecting ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Reason, e.g. Photo is blurry, licence number not readable"
            className="h-10 flex-1 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
          />
          <Button variant="dark" className="h-10" loading={busy === 'REJECTED'} onClick={() => review('REJECTED')}>
            Reject document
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

function KycReview({ userId, status, hasProof, isDriver, note, pendingDocs, onChanged }: { userId: string; status: KycStatus; hasProof: boolean | undefined; isDriver: boolean; note: string | null; pendingDocs: number; onChanged: () => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const noLicence = isDriver && hasProof === false;

  const decide = async (next: 'VERIFIED' | 'REJECTED') => {
    if (next === 'REJECTED' && reason.trim().length < 3) return setErr('Write the reason. The user sees it in the app.');
    setErr(null);
    setBusy(next);
    try {
      await api.admin.reviewKyc(userId, { status: next, note: reason.trim() || undefined });
      setReason('');
      await onChanged();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="h-fit space-y-4 p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-semibold">KYC review</h2>
        <KycBadge status={status} hasProof={hasProof} />
      </div>
      {note ? <p className="rounded-xl bg-canvas px-4 py-3 text-sm text-muted">Last note: {note}</p> : null}
      {pendingDocs > 0 ? (
        <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm">
          {pendingDocs} document{pendingDocs > 1 ? 's' : ''} still pending review.
        </p>
      ) : null}
      <label className="block">
        <span className="mb-2 block text-sm font-semibold">Note to the user</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          placeholder="Required when rejecting"
          className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm outline-none focus:border-primary"
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" loading={busy === 'REJECTED'} disabled={status === 'REJECTED' && !reason} onClick={() => decide('REJECTED')}>
          Reject
        </Button>
        <Button loading={busy === 'VERIFIED'} disabled={status === 'VERIFIED' || noLicence} title={noLicence ? 'Needs a driving licence' : undefined} onClick={() => decide('VERIFIED')}>
          Verify
        </Button>
      </div>
      {err ? <p className="text-sm text-danger">{err}</p> : null}
      {noLicence ? <p className="text-sm text-muted">There is no driving licence to check. The driver has to upload it before you can verify them.</p> : null}
      <p className="text-xs text-subtle">
        {isDriver ? <>Verifying also approves the licence and the pending trucks that have an RC upload or a DigiLocker record, with their files. Open each file first. </> : null}
        The user gets a notification either way.
      </p>
    </Card>
  );
}

export function DetailSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-72" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
