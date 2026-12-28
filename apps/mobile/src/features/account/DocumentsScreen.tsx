import { documentTypeLabel, formatBytes, verificationStatusLabel, type DocumentRecord, type DocumentType } from '@goodskart/shared-types';
import type { UploadFile } from '@goodskart/api-client';
import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { AppText, BackButton, Badge, Banner, Button, Card, CardSkeleton, ChipGroup, EmptyState, ErrorState, ListRow, PageTitle, Screen, TextField } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorMessage, useApi } from '@/lib/use-api';
import { space } from '@/theme';
import { verificationTint } from './VehiclesScreen';

// Licence and RC are uploaded on their own pages (with the record check); Aadhaar is not asked of drivers.
const DRIVER_DOCS: DocumentType[] = ['VEHICLE_INSURANCE', 'VEHICLE_PERMIT', 'PAN_CARD'];
const SUPPLIER_DOCS: DocumentType[] = ['GST_CERTIFICATE', 'PAN_CARD', 'AADHAAR', 'OTHER'];

/** Account > Documents: upload KYC documents (photo or PDF) and see their review status. */
export function DocumentsScreen() {
  const { user, reload } = useAuth();
  const t = useT();
  const types = user?.role === 'DRIVER' ? DRIVER_DOCS : SUPPLIER_DOCS;
  const q = useApi(() => api.me.documents());
  const [type, setType] = useState<DocumentType>();
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const pickAndUpload = async () => {
    if (!type) return setError('Choose which document you are uploading.');
    setError(undefined);
    const res = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    const file: UploadFile =
      Platform.OS === 'web' && a.file ? a.file : { uri: a.uri, name: a.name, type: a.mimeType ?? 'application/octet-stream' };
    setBusy(true);
    try {
      await api.me.uploadDocument({ type, file, number: number || undefined });
      setType(undefined);
      setNumber('');
      await q.refetch();
      void reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (d: DocumentRecord) => {
    setError(undefined);
    try {
      await api.me.deleteDocument(d.id);
      await q.refetch();
      void reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refetch}>
      <BackButton />
      <PageTitle eyebrow="Account" title="Documents" subtitle="Clear photos or PDFs, up to 8 MB. Our team checks each one." />
      {user?.role === 'DRIVER' ? (
        <Card padded={false}>
          <ListRow icon="credit-card" tint="blue" title={t('drivingLicence')} subtitle={t('rcAndLicenceElsewhere')} onPress={() => router.push('/account/licence')} />
          <ListRow icon="truck" tint="blue" title={t('d_VEHICLE_RC')} onPress={() => router.push('/account/vehicles')} last />
        </Card>
      ) : null}
      <Card style={{ gap: space.md }}>
        <ChipGroup label="Document" options={types.map((dt) => ({ value: dt, label: documentTypeLabel[dt], icon: 'file-text' as const }))} value={type} onChange={setType} />
        <TextField label="Document number" optional autoCapitalize="characters" value={number} onChangeText={setNumber} />
        <Button title="Choose file and upload" iconLeft="upload" loading={busy} onPress={pickAndUpload} />
      </Card>
      {error ? <Banner icon="alert-circle" tint="red" failed title="Upload problem" message={error} /> : null}
      {q.loading ? (
        <CardSkeleton />
      ) : q.error ? (
        <ErrorState message={q.error} onRetry={q.refetch} />
      ) : !q.data?.length ? (
        <EmptyState icon="file-text" title="No documents yet" message="Upload your documents to get verified faster." />
      ) : (
        q.data.map((d) => (
          <Card key={d.id} style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <AppText variant="bodyStrong" style={{ flex: 1 }}>{documentTypeLabel[d.type]}</AppText>
              <Badge label={verificationStatusLabel[d.status]} tint={verificationTint[d.status]} dot />
            </View>
            <AppText variant="small" color="textMuted" numberOfLines={1}>{`${d.fileName} · ${formatBytes(d.sizeBytes)}${d.number ? ` · ${d.number}` : ''}`}</AppText>
            {d.reviewNote ? <AppText variant="small" color="danger">{d.reviewNote}</AppText> : null}
            {d.status !== 'APPROVED' ? <Button title="Delete" size="sm" variant="ghost" iconLeft="trash-2" onPress={() => remove(d)} /> : null}
          </Card>
        ))
      )}
    </Screen>
  );
}
