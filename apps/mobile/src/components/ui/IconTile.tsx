import Feather from '@expo/vector-icons/Feather';
import { View } from 'react-native';
import { radius, tints, type Tint } from '@/theme';
import type { IconName } from './Icon';

export function IconTile({ name, tint = 'blue', size = 44 }: { name: IconName; tint?: Tint; size?: number }) {
  const t = tints[tint];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size >= 44 ? radius.md : radius.sm,
        backgroundColor: t.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Feather name={name} size={Math.round(size * 0.45)} color={t.fg} />
    </View>
  );
}
