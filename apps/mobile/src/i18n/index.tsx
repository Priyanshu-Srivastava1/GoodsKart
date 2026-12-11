import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tokenStorage } from '@/lib/storage';
import { STRINGS, type StringKey } from './strings';

export type Lang = 'en' | 'hi';
const KEY = 'gk.lang';

type Vars = Record<string, string | number>;
export type T = (key: StringKey, vars?: Vars) => string;

interface I18n {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: T;
}

const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? '')) : s);
const make = (lang: Lang): T => (key, vars) => fill(STRINGS[key][lang === 'hi' ? 1 : 0], vars);

const Ctx = createContext<I18n>({ lang: 'en', setLang: () => undefined, t: make('en') });

/** App language (English / Hindi), remembered on the device. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');
  useEffect(() => {
    void tokenStorage.get(KEY).then((v) => {
      if (v === 'hi' || v === 'en') setLangState(v);
    });
  }, []);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    void tokenStorage.set(KEY, l);
  }, []);
  // Website: tell the browser the page language (screen readers, and no "translate this page?" prompt on Hindi).
  useEffect(() => {
    if (typeof document !== 'undefined') document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo(() => ({ lang, setLang, t: make(lang) }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
export const useT = () => useContext(Ctx).t;

/** Two big buttons, "English" and "हिंदी", for the very first screen. Each written in its own language. */
export function LangChooser() {
  const { lang, setLang } = useI18n();
  return (
    <View style={styles.big} accessibilityRole="radiogroup" accessibilityLabel="Language / भाषा">
      {(['en', 'hi'] as const).map((l) => (
        <Pressable key={l} onPress={() => setLang(l)} accessibilityRole="radio" accessibilityState={{ selected: lang === l }} style={[styles.bigOpt, lang === l && styles.bigOn]}>
          <Text style={[styles.bigTxt, lang === l && styles.txtOn]}>{l === 'en' ? 'English' : 'हिंदी'}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** "EN | हि" switch shown on the first screen and on Home. */
export function LangToggle() {
  const { lang, setLang } = useI18n();
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Language / भाषा">
      {(['en', 'hi'] as const).map((l) => (
        <Pressable key={l} onPress={() => setLang(l)} accessibilityRole="radio" accessibilityState={{ selected: lang === l }} accessibilityLabel={l === 'en' ? 'English' : 'हिंदी'} style={[styles.opt, lang === l && styles.on]} hitSlop={6}>
          <Text style={[styles.txt, lang === l && styles.txtOn]}>{l === 'en' ? 'EN' : 'हि'}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 999, padding: 3, backgroundColor: '#FFFFFF' },
  opt: { minWidth: 40, height: 34, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  on: { backgroundColor: '#0C1B3D' },
  txt: { fontSize: 15, fontWeight: '700', color: '#0C1B3D' },
  txtOn: { color: '#FFFFFF' },
  big: { flexDirection: 'row', gap: 10 },
  bigOpt: { flex: 1, height: 52, borderRadius: 14, borderWidth: 1.5, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  bigOn: { backgroundColor: '#0C1B3D', borderColor: '#0C1B3D' },
  bigTxt: { fontSize: 18, fontWeight: '700', color: '#0C1B3D' },
});

export type { StringKey };
