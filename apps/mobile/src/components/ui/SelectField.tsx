import type React from 'react';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n';
import { colors, fonts, radius, space } from '@/theme';
import { AppText } from './AppText';
import { useErrorSpot } from './error-spots';
import { Icon } from './Icon';

/** A searchable picker in a sheet. Used for long lists such as Indian states. */
export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder = 'Select',
  error,
  hideLabel = false,
  lead,
}: {
  label: string;
  /** Label only for screen readers and the picker title (compact search boxes). */
  hideLabel?: boolean;
  /** Small mark before the value (route dot). */
  lead?: React.ReactNode;
  value: string | undefined;
  options: readonly string[];
  onChange: (v: string) => void;
  placeholder?: string;
  error?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const filtered = useMemo(() => options.filter((o) => o.toLowerCase().includes(q.toLowerCase())), [options, q]);
  const spot = useErrorSpot(!!error);
  return (
    <View ref={spot} style={{ gap: space.sm }}>
      {hideLabel ? null : <AppText variant="smallStrong">{label}</AppText>}
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.field, error && { borderColor: colors.danger }]}>
        {lead}
        <AppText variant="body" color={value ? 'text' : 'textSubtle'} style={{ flex: 1 }} numberOfLines={1}>
          {value || placeholder}
        </AppText>
        <Icon name="chevron-down" size={18} color="textMuted" />
      </Pressable>
      {error ? <AppText variant="small" color="danger">{error}</AppText> : null}
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <AppText variant="h2">{label}</AppText>
            <Pressable onPress={() => setOpen(false)} hitSlop={12} accessibilityLabel="Close">
              <Icon name="x" size={22} />
            </Pressable>
          </View>
          <View style={styles.search}>
            <Icon name="search" size={18} color="textSubtle" />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t('search')}
              placeholderTextColor={colors.textSubtle}
              style={styles.searchInput}
            />
          </View>
          <FlatList
            data={filtered}
            keyExtractor={(i) => i}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                style={styles.option}
                onPress={() => {
                  onChange(item);
                  setOpen(false);
                  setQ('');
                }}>
                <AppText variant="body" style={{ flex: 1 }}>{item}</AppText>
                {item === value ? <Icon name="check" size={18} color="primary" /> : null}
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 54,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  sheet: { flex: 1, backgroundColor: colors.surface },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: space.xl },
  search: {
    marginHorizontal: space.xl,
    marginBottom: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.canvas,
    paddingHorizontal: space.lg,
  },
  searchInput: { flex: 1, paddingVertical: 12, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingVertical: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
