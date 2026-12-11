import { View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

/** GoodsKart wordmark: blue tile with a truck, "Goods" navy + "Kart" blue. */
export function Logo({ size = 40, inverse, showTagline }: { size?: number; inverse?: boolean; showTagline?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size > 60 ? radius.xxl : radius.md,
          backgroundColor: inverse ? colors.surface : colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Icon name="truck" size={Math.round(size * 0.5)} color={inverse ? 'primary' : 'textInverse'} />
      </View>
      <View>
        <AppText variant={size > 48 ? 'h1' : 'h3'} color={inverse ? 'textInverse' : 'text'}>
          Goods<AppText variant={size > 48 ? 'h1' : 'h3'} color={inverse ? 'textInverse' : 'primary'} style={inverse ? { opacity: 0.75 } : undefined}>Kart</AppText>
        </AppText>
        {showTagline ? (
          <AppText variant="eyebrow" color={inverse ? 'textInverse' : 'textMuted'} style={{ fontSize: 10, opacity: 0.8 }}>
            Move goods. Move India.
          </AppText>
        ) : null}
      </View>
    </View>
  );
}
