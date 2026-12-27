import type { KycStatus } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { Banner } from '@/components/ui';
import { useT } from '@/i18n';
import { kycText } from '@/i18n/labels';

/** One-line verification nudge on Home. Tapping it opens Profile, where documents are added. */
export function KycBanner({ status, hasProof, role }: { status: KycStatus | undefined; hasProof: boolean | undefined; role: 'DRIVER' | 'SUPPLIER' }) {
  const t = useT();
  if (!status || status === 'VERIFIED') return null;
  return (
    <Pressable onPress={() => router.push('/profile')} accessibilityRole="button">
      <Banner icon={status === 'REJECTED' ? 'alert-triangle' : 'shield'} tint={status === 'REJECTED' ? 'red' : 'amber'} title={kycText(t, status, hasProof)} message={role === 'DRIVER' ? t('kycPendingDriver') : t('kycPendingSupplier')} />
    </Pressable>
  );
}
