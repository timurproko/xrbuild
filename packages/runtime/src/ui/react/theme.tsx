/** @jsxRuntime automatic */
// Automatic JSX runtime here, so consumers compile this source the same without the repository's tsconfig.
import { createContext, useContext, type ReactNode } from 'react';
import { accentThemeFor, resolveUiKitTheme, type UiKitTheme, type UiKitThemeSelection } from '../visual-theme.ts';

const ThemeContext = createContext<UiKitTheme | undefined>(undefined);
export interface UiKitThemeProviderProps {
  theme?: UiKitThemeSelection;
  /** App-declared fallback; never masks an inherited provider choice. */
  defaultTheme?: UiKitThemeSelection;
  /** The app's colour for the Default (accent) theme, from its UI Kit settings; other themes ignore it. */
  accentColor?: string;
  children?: ReactNode;
}
export function UiKitThemeProvider({ theme, defaultTheme, accentColor, children }: UiKitThemeProviderProps) {
  const inherited = useContext(ThemeContext);
  const resolve = (selection: UiKitThemeSelection) => selection === 'accent' && accentColor ? accentThemeFor(accentColor) : resolveUiKitTheme(selection);
  const selected = theme === undefined ? inherited ?? (defaultTheme === undefined ? undefined : resolve(defaultTheme)) : resolve(theme);
  return <ThemeContext value={selected}>{children}</ThemeContext>;
}
/** Per-control override, inherited selection, then the library's unchanged Default. */
export function useUiKitTheme(override?: UiKitThemeSelection): UiKitTheme {
  const inherited = useContext(ThemeContext);
  return override === undefined ? inherited ?? resolveUiKitTheme() : resolveUiKitTheme(override);
}
