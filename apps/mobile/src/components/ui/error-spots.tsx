import { createContext, useContext, useEffect, useMemo, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Platform, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView } from 'react-native';
import { AppText } from './AppText';

/**
 * A page with a pinned button can hide the field that needs fixing: the button is pressed, the error appears below
 * the fold, and nothing seems to happen. So every error tells its page where it is, and the page scrolls the first
 * one into view (and puts the cursor there) when it appears, and again each time the pinned button is pressed.
 */
type ViewRef = ComponentRef<typeof View>;
interface Spot {
  view: RefObject<ViewRef | null>;
  focus?: () => void;
}
const Spots = createContext<((s: Spot) => () => void) | null>(null);
/** Set around a pinned footer: a Button in it calls this after its own onPress. */
export const FooterPress = createContext<(() => void) | null>(null);

type Box = { y: number; h: number };
const measure = (v: ViewRef | null) =>
  new Promise<Box | null>((resolve) => {
    if (!v) return resolve(null);
    // A view that is gone never answers on a phone.
    const late = setTimeout(() => resolve(null), 300);
    v.measureInWindow((_x, y, _w, h) => {
      clearTimeout(late);
      resolve(h ? { y, h } : null);
    });
  });

/** For a page: props for its ScrollView and the view around it, and the two providers to wrap the body and footer in. */
export function useErrorSpots() {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const frame = useRef<ViewRef>(null);
  const offset = useRef(0);
  const spots = useRef(new Set<Spot>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return useMemo(() => {
    const show = async () => {
      const list = await Promise.all([...spots.current].map(async (s) => ({ s, box: await measure(s.view.current) })));
      const first = list.filter((x): x is { s: Spot; box: Box } => !!x.box).sort((a, b) => a.box.y - b.box.y)[0];
      const page = await measure(frame.current);
      if (!first || !page) return;
      const { y, h } = first.box;
      if (y < page.y + 8 || y + h > page.y + page.h - 8) {
        // A third of the way down, so what belongs to it (the choices above, the hint below) is in view too.
        const above = Math.max(16, Math.min(page.h * 0.3, (page.h - h) / 2));
        scroll.current?.scrollTo({ y: Math.max(0, offset.current + y - page.y - above), animated: true });
      }
      first.s.focus?.();
    };
    // Wait for the errors to be drawn; several at once count as one.
    const reveal = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void show(), 60);
    };
    const add = (s: Spot) => {
      spots.current.add(s);
      reveal();
      return () => void spots.current.delete(s);
    };
    return {
      frame,
      scrollProps: {
        ref: scroll,
        scrollEventThrottle: 32,
        onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          offset.current = e.nativeEvent.contentOffset.y;
        },
      },
      body: (children: ReactNode) => <Spots.Provider value={add}>{children}</Spots.Provider>,
      footer: (children: ReactNode) => <FooterPress.Provider value={reveal}>{children}</FooterPress.Provider>,
    };
  }, []);
}

/** For a field: put the returned ref on the view to bring into view while `active` (it has an error). */
export function useErrorSpot(active: boolean, focus?: () => void) {
  const view = useRef<ViewRef>(null);
  const add = useContext(Spots);
  const latest = useRef(focus);
  latest.current = focus;
  useEffect(() => (active && add ? add({ view, focus: () => latest.current?.() }) : undefined), [active, add]);
  return view;
}

/** Focus without the browser's own jump: the page scrolls smoothly by itself. */
export const quietFocus = (input: { focus: () => void } | null) => (Platform.OS === 'web' ? (input as unknown as HTMLElement | null)?.focus({ preventScroll: true }) : input?.focus());

/** Red text for a question that is not a text field (a list of choices). */
export function FieldError({ children }: { children: string }) {
  const view = useErrorSpot(true);
  return (
    <View ref={view} accessibilityRole="alert">
      <AppText variant="small" color="danger">{children}</AppText>
    </View>
  );
}
