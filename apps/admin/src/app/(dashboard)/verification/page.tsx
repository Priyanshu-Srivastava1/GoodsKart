import { Suspense } from 'react';
import { VerificationQueues, VerificationSkeleton } from './VerificationQueues';

/** /verification?tab=…: trucks to approve, approved trucks, rejected documents, and the audit history. */
export default function VerificationPage() {
  return (
    <Suspense fallback={<VerificationSkeleton />}>
      <VerificationQueues />
    </Suspense>
  );
}
