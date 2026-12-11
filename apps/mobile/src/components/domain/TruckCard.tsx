import { availabilityLabel, formatINR, formatShortDate, truckTypeLabel, type Availability, type TruckSearchResult } from '@goodskart/shared-types';
import { Image, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { colors, radius, space, type Tint } from '@/theme';
import { AppText, Badge, Button, Card, Icon } from '../ui';

const tint: Record<Availability, Tint> = { AVAILABLE: 'green', AVAILABLE_LATER: 'amber', ON_TRIP: 'violet', OFFLINE: 'navy' };

export function TruckPhoto({ url, size = 84 }: { url: string | null; size?: number }) {
  const uri = api.mediaUrl(url);
  return uri ? (
    <Image source={{ uri }} style={[styles.photo, { width: size, height: size }]} accessibilityLabel="Truck photo" />
  ) : (
    <View style={[styles.photo, styles.placeholder, { width: size, height: size }]}>
      <Icon name="truck" size={size / 3} color="textSubtle" />
    </View>
  );
}

/** A truck in search results: photo, registration, type, capacity, driver, rating, availability, distance, freight. */
export function TruckCard({ truck, onRequest }: { truck: TruckSearchResult; onRequest?: () => void }) {
  const t = truck;
  return (
    <Card style={{ gap: space.md }}>
      <View style={styles.row}>
        <TruckPhoto url={t.photoUrl} />
        <View style={{ flex: 1, gap: 3 }}>
          <AppText variant="bodyStrong" style={{ letterSpacing: 0.5 }}>{t.registrationNumber}</AppText>
          <AppText variant="small" color="textMuted">{`${truckTypeLabel[t.truckType]} · ${t.capacityTonnes} t${t.make ? ` · ${t.make}` : ''}`}</AppText>
          <View style={styles.inline}>
            <Icon name="user" size={13} color="textMuted" />
            <AppText variant="small" numberOfLines={1} style={{ flexShrink: 1 }}>{t.driver.name}</AppText>
            <Icon name="star" size={13} color="warning" />
            <AppText variant="smallStrong">{t.driver.rating ? t.driver.rating.toFixed(1) : 'New'}</AppText>
            <AppText variant="caption" color="textMuted">{`· ${t.driver.completedTrips} trips`}</AppText>
          </View>
          <Badge label={t.availability === 'AVAILABLE_LATER' && t.availableFrom ? `Free from ${formatShortDate(t.availableFrom)}` : availabilityLabel[t.availability]} tint={tint[t.availability]} dot />
        </View>
      </View>
      <View style={styles.footer}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="caption" color="textMuted">
            {`${t.distanceKm != null ? `${t.distanceKm} km away` : t.currentCity} · ₹${Math.round(t.ratePerKm / 100)}/km`}
          </AppText>
          {t.estimatedFreight != null ? <AppText variant="h3">{`≈ ${formatINR(t.estimatedFreight)}`}</AppText> : <AppText variant="smallStrong">{`Now in ${t.currentCity}`}</AppText>}
        </View>
        {onRequest ? <Button title="Request" size="sm" iconLeft="send" onPress={onRequest} /> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  photo: { borderRadius: radius.lg, backgroundColor: colors.canvas },
  placeholder: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  footer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
});
