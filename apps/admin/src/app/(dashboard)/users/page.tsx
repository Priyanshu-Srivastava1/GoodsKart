import { Suspense } from 'react';
import { DetailSkeleton, UserDetail } from './UserDetail';

/** /users?id=…: the id is read from the URL in the browser, so the detail streams in behind a skeleton. */
export default function UserDetailPage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <UserDetail />
    </Suspense>
  );
}
