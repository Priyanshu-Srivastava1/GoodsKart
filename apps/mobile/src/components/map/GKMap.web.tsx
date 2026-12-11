import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Icon } from '@/components/ui';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { GOOGLE_BROWSER_KEY } from './config';
import { googleAuthFailed } from './google-loader';
import { GoogleMapWeb } from './GoogleMapWeb';
import { LeafletMapWeb } from './LeafletMapWeb';
import type { GKMapProps } from './types';

/**
 * Website map. Google Maps (JavaScript API) when EXPO_PUBLIC_GOOGLE_MAPS_BROWSER_KEY is set and Google accepts it.
 * If the key is missing or Google refuses it, a clear "Google Maps is not set up" error is shown on the map (in
 * every build, not only development) and a basic OpenStreetMap map stays underneath so bookings and tracking keep
 * working. It never looks like Google Maps is working when it is not.
 */
export function GKMap(props: GKMapProps) {
  const [failed, setFailed] = useState<string | null>(GOOGLE_BROWSER_KEY ? (googleAuthFailed() ? 'AUTH_FAILED' : null) : 'NO_KEY');
  const google = !failed;
  return (
    <View style={props.fill ? StyleSheet.absoluteFill : undefined}>
      {google ? (
        <GoogleMapWeb {...props} onFail={setFailed} />
      ) : (
        // Keep pins and routes out from under the error strip.
        <LeafletMapWeb {...props} insets={{ ...props.insets, top: (props.insets?.top ?? 0) + NOTE_H }} />
      )}
      {failed ? <MapSetupNote why={failed} top={(props.insets?.top ?? 0) + 8} left={(props.insets?.left ?? 0) + 8} /> : null}
    </View>
  );
}

/** Room kept for the setup error strip. */
const NOTE_H = 58;

function MapSetupNote({ why, top, left }: { why: string; top: number; left: number }) {
  const t = useT();
  return (
    <View pointerEvents="none" style={[styles.note, { top, left }]} accessibilityRole="alert">
      <Icon name="alert-triangle" size={16} color="textInverse" />
      <View style={{ flexShrink: 1 }}>
        <AppText variant="caption" color="textInverse" style={{ fontWeight: '700' }}>{why === 'NO_KEY' ? t('mapNotSetUp') : t('mapKeyRejected')}</AppText>
        <AppText variant="caption" color="textInverse" numberOfLines={2}>{__DEV__ ? (why === 'NO_KEY' ? t('mapNoKeyDev') : t('mapKeyRejectedDev', { why })) : t('mapBasicShown')}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { position: 'absolute', right: 70, maxWidth: 460, flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: colors.danger, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md, zIndex: 6 },
});
