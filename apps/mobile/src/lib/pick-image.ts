import type { UploadFile } from '@goodskart/api-client';
import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

export interface PickedImage {
  /** Local preview URI */
  uri: string;
  file: UploadFile;
}

/** Pick one or more photos (JPEG, PNG or WebP) from the device. Returns [] when cancelled. */
export async function pickImages(multiple = false): Promise<PickedImage[]> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'image/webp'], multiple, copyToCacheDirectory: true });
  if (res.canceled) return [];
  return res.assets.map((a) => ({
    uri: a.uri,
    file: Platform.OS === 'web' && a.file ? a.file : { uri: a.uri, name: a.name, type: a.mimeType ?? 'image/jpeg' },
  }));
}

/** Pick one photo or PDF of a document (RC, licence). Returns null when cancelled. */
export async function pickDocumentFile(): Promise<UploadFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], copyToCacheDirectory: true });
  const a = res.canceled ? undefined : res.assets[0];
  if (!a) return null;
  return Platform.OS === 'web' && a.file ? a.file : { uri: a.uri, name: a.name, type: a.mimeType ?? 'application/octet-stream' };
}
