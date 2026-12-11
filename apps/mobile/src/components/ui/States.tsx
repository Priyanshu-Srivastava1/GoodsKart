import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, type DimensionValue } from 'react-native';
import { colors, radius, space, type Tint } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { IconTile } from './IconTile';
import type { IconName } from './Icon';

export function Skeleton({ height = 16, width = '100%', r = radius.sm }: { height?: number; width?: DimensionValue; r?: number }) {
  const opacity = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={{ height, width, borderRadius: r, backgroundColor: '#E5EAF1', opacity }} />;
}

/** Card-shaped placeholders that match the real layout, so content does not jump when it loads. */
export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <View style={styles.skeletonCard} accessibilityLabel="Loading">
      <Skeleton height={40} width={40} r={radius.md} />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} height={i === 0 ? 22 : 12} width={i === 0 ? '50%' : i % 2 ? '85%' : '65%'} />
      ))}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  tint = 'blue',
}: {
  icon: IconName;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  tint?: Tint;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.halo}>
        <IconTile name={icon} tint={tint} size={60} />
      </View>
      <AppText variant="h3" align="center">{title}</AppText>
      <AppText variant="small" color="textMuted" align="center" style={{ maxWidth: 280 }}>
        {message}
      </AppText>
      {actionLabel && onAction ? (
        <Button title={actionLabel} variant="secondary" size="sm" fullWidth={false} onPress={onAction} style={{ marginTop: space.sm }} />
      ) : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <EmptyState
      icon="wifi-off"
      tint="red"
      title="Couldn't load this"
      message={message}
      actionLabel={onRetry ? 'Try again' : undefined}
      onAction={onRetry}
    />
  );
}

const styles = StyleSheet.create({
  skeletonCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.md,
  },
  empty: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xxxl,
    paddingHorizontal: space.xl,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: '#EDF1F6',
  },
  halo: { padding: 10, borderRadius: 999, backgroundColor: colors.background, marginBottom: space.xs },
});
