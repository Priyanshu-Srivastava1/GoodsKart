import { View } from 'react-native';
import { radius, space, tints, type Tint } from '@/theme';
import { AppText } from './AppText';

export function Badge({ label, tint = 'blue', dot }: { label: string; tint?: Tint; dot?: boolean }) {
  const t = tints[tint];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        alignSelf: 'flex-start',
        backgroundColor: t.bg,
        borderRadius: radius.pill,
        paddingHorizontal: space.sm + 2,
        paddingVertical: 4,
      }}>
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.fg }} /> : null}
      <AppText variant="caption" style={{ color: t.fg }}>
        {label}
      </AppText>
    </View>
  );
}
