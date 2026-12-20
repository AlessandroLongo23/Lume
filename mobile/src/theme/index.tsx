import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme, type TextStyle } from 'react-native';
import { darkColors, duration, indigo, lightColors, radius } from './tokens.generated';

/**
 * The Lume design system, adapted for phones.
 *
 * Colors are the web's --lume-* roles (compiled from src/styles/tokens by
 * scripts/build-tokens.mjs), light and dark. What changes on mobile:
 * - the working text size is 16 (web admin uses 14): the app's readers are
 *   salon clients of every age, reading at arm's length;
 * - controls are 48 tall and every touch target is at least 44;
 * - edges are 1px hairlines in the `line`/`edge` roles (React Native has no
 *   inset box-shadow ring), and cards stay flat.
 */
export type Colors = { [K in keyof typeof lightColors]: string };

export const fonts = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
} as const;

/** Type ramp: headline 28 · title 20 · subtitle 17 · body 16 · bodySm 14 · label 13 · caption 11 (the floor). */
export const type = {
  display: { fontFamily: fonts.medium, fontSize: 34, lineHeight: 38, letterSpacing: -1 },
  headline: { fontFamily: fonts.medium, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  title: { fontFamily: fonts.medium, fontSize: 20, lineHeight: 25, letterSpacing: -0.4 },
  subtitle: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22 },
  bodySm: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 15 },
} satisfies Record<string, TextStyle>;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
export const control = { sm: 36, md: 48, lg: 56 } as const;
export const gutter = 20;

export { duration, indigo, radius };

type Theme = { colors: Colors; dark: boolean };
const ThemeContext = createContext<Theme>({ colors: lightColors, dark: false });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const value = useMemo<Theme>(
    () => ({ colors: scheme === 'dark' ? darkColors : lightColors, dark: scheme === 'dark' }),
    [scheme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
