import { View } from 'react-native';
import { initials } from '@goodskart/shared-types';
import { colors, radius } from '@/theme';
import { AppText } from './AppText';

export function Avatar({ name, size = 44, tone = 'navy' }: { name: string | null | undefined; size?: number; tone?: 'navy' | 'blue' }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size > 56 ? radius.xl : radius.md,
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
