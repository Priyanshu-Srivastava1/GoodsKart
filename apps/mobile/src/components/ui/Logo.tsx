import { View } from 'react-native';
import { colors, space } from '@/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

/** Apna Vahaan wordmark: blue tile with a truck, "Apna" navy + "Vahaan" blue. */
/** `inverse`: white mark on a blue page. `light`: blue mark with white words, for navy backgrounds. */
export function Logo({ size = 40, inverse, light, showTagline }: { size?: number; inverse?: boolean; light?: boolean; showTagline?: boolean }) {
  const onDark = inverse || light;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
          backgroundColor: inverse ? colors.surface : colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Icon name="truck" size={Math.round(size * 0.48)} color={inverse ? 'primary' : 'textInverse'} />
        <View style={{ position: 'absolute', top: size * 0.16, right: size * 0.16, width: size * 0.14, height: size * 0.14, borderRadius: size, backgroundColor: colors.accent }} />
      </View>
      <View>
        <AppText variant={size > 48 ? 'h1' : 'h3'} color={onDark ? 'textInverse' : 'text'}>
          Apna <AppText variant={size > 48 ? 'h1' : 'h3'} color={onDark ? 'textInverse' : 'primary'} style={inverse ? { opacity: 0.75 } : light ? { color: '#7FA8FF' } : undefined}>Vahaan</AppText>
        </AppText>
        {showTagline ? (
          <AppText variant="eyebrow" color={onDark ? 'textInverse' : 'textMuted'} style={{ fontSize: 10, opacity: 0.7 }}>
            Move Goods. Move India.
          </AppText>
        ) : null}
      </View>
    </View>
  );
}
