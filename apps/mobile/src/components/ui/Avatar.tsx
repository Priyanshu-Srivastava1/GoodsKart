import { View } from 'react-native';
import { initials } from '@goodskart/shared-types';
import { colors } from '@/theme';
import { AppText } from './AppText';

export function Avatar({ name, size = 44, tone = 'navy', square = false }: { name: string | null | undefined; size?: number; tone?: 'navy' | 'blue'; square?: boolean }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: square ? Math.round(size * 0.28) : size / 2,
        backgroundColor: tone === 'navy' ? colors.navy : colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <AppText variant={size > 56 ? 'h2' : 'smallStrong'} color="textInverse">
        {initials(name)}
      </AppText>
    </View>
  );
}
