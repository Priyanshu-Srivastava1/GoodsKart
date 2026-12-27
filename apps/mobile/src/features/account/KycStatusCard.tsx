import { kycStatusLabel, type KycStatus } from '@goodskart/shared-types';
import { Banner } from '@/components/ui';

/** Shows where verification stands, including the reviewer's note when something was rejected. */
export function KycStatusCard({ status, hasProof, note }: { status: KycStatus; hasProof?: boolean; note: string | null }) {
  if (status === 'VERIFIED') return <Banner icon="check-circle" tint="green" title="Verified" message="Changing your ID details sends them for review again." />;
  if (status === 'REJECTED') return <Banner icon="alert-circle" tint="red" title="Verification rejected" message={note ?? 'Fix the details below and upload clear documents.'} />;
  if (hasProof === false) return <Banner icon="upload" tint="amber" title="Not verified yet" message="Upload your documents in Profile. Our team checks them after that." />;
  return <Banner icon="clock" tint="amber" title={kycStatusLabel[status]} message="Our team usually reviews new accounts within one working day." />;
}
