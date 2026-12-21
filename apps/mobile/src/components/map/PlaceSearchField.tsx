import type { PlaceResult, PlaceSuggestion } from '@goodskart/shared-types';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText, Icon, type IconName } from '@/components/ui';
import { useI18n } from '@/i18n';
import { placeDetails, reversePlace, searchPlaces } from '@/lib/places';
import { errorMessage } from '@/lib/use-api';
import { colors, fonts, radius, space } from '@/theme';

/** Web: a mouse press on the list keeps focus in the box (react-native-web passes onMouseDown to the element). */
const keepFocus = (Platform.OS === 'web' ? { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } : {}) as object;

const newToken = () => Array.from({ length: 24 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[Math.floor(Math.random() * 64)]).join('');

export interface ExtraOption {
  key: string;
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
}

/**
 * Address search box (Ola-style): type a city, area, address or PIN code and pick from the list.
 * Google Places or Ola Maps through our API when the server key is set; otherwise our own list of places.
 * One session token per search, so Google bills one session instead of every keystroke.
 */
export function PlaceSearchField({
  value,
  placeholder,
  dot,
  active,
  onFocus,
  onPick,
  near,
  extra = [],
}: {
  /** Text shown when not typing (the chosen place). */
  value: string;
  placeholder: string;
  dot: 'pickup' | 'drop';
  /** Highlighted: map taps fill this field. */
  active?: boolean;
  onFocus?: () => void;
  onPick: (p: PlaceResult) => void;
  near?: { lat: number; lng: number } | null;
  /** Shown when the box is focused and empty: saved addresses, "use my location". */
  extra?: ExtraOption[];
}) {
  const { t, lang } = useI18n();
  const [text, setText] = useState<string | null>(null);
  const [items, setItems] = useState<PlaceSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [focused, setFocused] = useState(false);
  /** The suggestion being opened, shown in the box until its point arrives. */
  const [chosen, setChosen] = useState<string | null>(null);
  const token = useRef(newToken());
  const seq = useRef(0);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    const q = text?.trim() ?? '';
    if (q.length < 2) {
      seq.current++; // ignore an answer still on its way
      setBusy(false);
      setItems([]);
      setError(undefined);
      return;
    }
    const n = ++seq.current;
    setError(undefined);
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await searchPlaces({ input: q, sessionToken: token.current, near: near ?? undefined, lang }, (more) => {
          // Street and area matches from OpenStreetMap, a moment later.
          if (n === seq.current) {
            setItems(more);
            setError(undefined);
          }
        });
        if (n === seq.current) {
          setItems(r);
          setError(r.length ? undefined : t('noPlaceFound'));
        }
      } catch (e) {
        if (n === seq.current) setError(errorMessage(e));
      } finally {
        if (n === seq.current) setBusy(false);
      }
    }, 180);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const pick = async (s: PlaceSuggestion) => {
    // Show the chosen place in the box straight away, close the list and stop any search still on its way.
    seq.current++;
    const label = s.secondary ? `${s.main}, ${s.secondary}` : s.main;
    setChosen(label);
    setText(null);
    setItems([]);
    setFocused(false);
    setBusy(true);
    setError(undefined);
    input.current?.blur();
    try {
      const at = s.lat != null && s.lng != null ? { lat: s.lat, lng: s.lng } : null;
      let p = await placeDetails(s.id, { sessionToken: token.current, lang }).catch((e: unknown) => {
        if (!at) throw e;
        return reversePlace(at.lat, at.lng, lang);
      });
      // The search gave this place's exact point: if the address lookup only found the nearest city, keep the
      // place that was chosen (its name and point) and only take the city and state from the lookup.
      if (at && p.approximate) p = { ...p, ...at, address: label, pincode: p.pincode ?? /\b\d{6}\b/.exec(label)?.[0] ?? null, approximate: false };
      token.current = newToken();
      onPick(p);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setChosen(null);
      setBusy(false);
    }
  };

  const typing = text !== null;
  const showExtra = focused && !text?.trim() && extra.length > 0;
  return (
    <View>
      <View style={[styles.row, active && styles.rowActive]}>
        <View style={dot === 'pickup' ? styles.dotPickup : styles.dotDrop} />
        <TextInput
          ref={input}
          value={typing ? text : (chosen ?? value)}
          placeholder={placeholder}
          placeholderTextColor={colors.textSubtle}
          onChangeText={setText}
          onFocus={() => {
            setFocused(true);
            setText('');
            setError(undefined);
            onFocus?.();
          }}
          onBlur={() => setTimeout(() => {
            setFocused(false);
            setText(null);
          }, 200)}
          style={styles.input}
          accessibilityLabel={placeholder}
          autoCorrect={false}
          returnKeyType="search"
        />
        {busy ? <ActivityIndicator size="small" color={colors.primary} /> : null}
      </View>
      {!focused && error ? <AppText variant="small" color="danger" style={{ paddingHorizontal: space.sm, paddingTop: 4 }}>{error}</AppText> : null}
      {focused && (items.length || showExtra || error) ? (
        // Web: a click on the list must not take focus from the box first, or the list closes before the click lands.
        <View style={styles.list} {...keepFocus}>
          {showExtra
            ? extra.map((o) => (
                <Pressable key={o.key} style={styles.item} onPress={() => { input.current?.blur(); o.onPress(); }} accessibilityRole="button">
                  <Icon name={o.icon} size={18} color="primary" />
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyStrong" numberOfLines={1}>{o.title}</AppText>
                    {o.subtitle ? <AppText variant="caption" color="textMuted" numberOfLines={1}>{o.subtitle}</AppText> : null}
                  </View>
                </Pressable>
              ))
            : null}
          {items.map((s) => (
            <Pressable key={s.id} style={styles.item} onPress={() => pick(s)} accessibilityRole="button">
              <Icon name="map-pin" size={18} color="textMuted" />
              <View style={{ flex: 1 }}>
                <PlaceName name={s.main} typed={text ?? ''} />
                {s.secondary ? <AppText variant="caption" color="textMuted" numberOfLines={1}>{s.secondary}</AppText> : null}
              </View>
            </Pressable>
          ))}
          {error ? <AppText variant="small" color="danger" style={{ padding: space.sm }}>{error}</AppText> : null}
          {items[0]?.source === 'cities' ? <AppText variant="caption" color="textSubtle" style={{ paddingHorizontal: space.sm, paddingBottom: space.xs }}>{t('cityListOnly')}</AppText> : null}
          {items.some((s) => s.source === 'osm') ? <AppText variant="caption" color="textSubtle" style={{ paddingHorizontal: space.sm, paddingBottom: space.xs }}>{t('osmAttribution')}</AppText> : null}
          {items.some((s) => s.source === 'places') ? <AppText variant="caption" color="textSubtle" style={{ paddingHorizontal: space.sm, paddingBottom: space.xs }}>{t('placesAttribution')}</AppText> : null}
        </View>
      ) : null}
    </View>
  );
}

/** The typed letters in bold, the rest lighter, so the right row is quick to spot. */
function PlaceName({ name, typed }: { name: string; typed: string }) {
  const q = typed.trim().toLowerCase();
  const at = q ? name.toLowerCase().indexOf(q) : -1;
  if (at < 0) return <AppText variant="bodyStrong" numberOfLines={1}>{name}</AppText>;
  return (
    <AppText variant="body" numberOfLines={1}>
      {name.slice(0, at)}
      <AppText variant="bodyStrong">{name.slice(at, at + q.length)}</AppText>
      {name.slice(at + q.length)}
    </AppText>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.canvas, borderRadius: radius.md, paddingHorizontal: space.md, minHeight: 48, borderWidth: 1.5, borderColor: 'transparent' },
  rowActive: { borderColor: colors.primary, backgroundColor: '#fff' },
  dotPickup: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.success },
  dotDrop: { width: 12, height: 12, borderRadius: 2, backgroundColor: colors.danger },
  input: { flex: 1, fontFamily: fonts?.medium, fontSize: 16, color: colors.text, paddingVertical: 12, outlineStyle: 'none' } as object,
  list: { marginTop: 4, backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
});
