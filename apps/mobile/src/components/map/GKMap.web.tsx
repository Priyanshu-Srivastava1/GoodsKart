import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GOOGLE_BROWSER_KEY } from './config';
import { googleAuthFailed } from './google-loader';
import { GoogleMapWeb } from './GoogleMapWeb';
import { LeafletMapWeb } from './LeafletMapWeb';
import type { GKMapProps } from './types';

/**
 * Website map. Google Maps (JavaScript API) only when EXPO_PUBLIC_GOOGLE_MAPS_BROWSER_KEY is set and Google accepts
 * it. Otherwise the free OpenStreetMap map (Leaflet), which is the normal map for now: nothing is shown to users about
 * Google. A rejected key is reported in the browser console so it can be fixed.
 */
export function GKMap(props: GKMapProps) {
  const [failed, setFailed] = useState<string | null>(GOOGLE_BROWSER_KEY ? (googleAuthFailed() ? 'AUTH_FAILED' : null) : 'NO_KEY');
  useEffect(() => {
    if (failed && failed !== 'NO_KEY') console.warn(`Google Maps key not accepted (${failed}); showing the OpenStreetMap map.`);
  }, [failed]);
  return (
    <View style={props.fill ? StyleSheet.absoluteFill : undefined}>
      {failed ? <LeafletMapWeb {...props} /> : <GoogleMapWeb {...props} onFail={setFailed} />}
    </View>
  );
}
