import { createContext, useContext, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { colors, space } from '@/theme';

export interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  background?: 'background' | 'surface';
  edges?: Edge[];
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: ViewStyle;
}

/** True under the main tabs, where the app top bar already sits below the status bar (so pages skip the top inset). */
export const TopBarContext = createContext(false);
export const useUnderTopBar = () => useContext(TopBarContext);

/** Safe-area page shell with optional scroll, pull-to-refresh and a pinned footer (for primary CTAs). */
export function Screen({
  children,
  scroll = true,
  background = 'background',
  edges = ['top'],
  footer,
  refreshing,
  onRefresh,
  contentStyle,
}: ScreenProps) {
  const underBar = useUnderTopBar();
  const safeEdges = underBar ? edges.filter((e) => e !== 'top') : edges;
  const bg = { backgroundColor: colors[background] };
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[styles.content, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined
      }>
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.content, { flex: 1 }, contentStyle]}>{children}</View>
  );
  return (
    <SafeAreaView style={[styles.root, bg]} edges={safeEdges}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.center}>{body}</View>
        {footer ? <View style={[styles.footer, bg]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // Keeps the layout phone-width on tablets and the web preview.
  center: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' },
  content: { padding: space.xl, gap: space.lg, flexGrow: 1 },
  footer: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    paddingBottom: space.xl,
    gap: space.md,
  },
});
