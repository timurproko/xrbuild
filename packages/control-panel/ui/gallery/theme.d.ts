// design-system/theme.js is a classic script that every page loads first; it publishes the theme switch on window.
interface Window {
  xrbTheme: { get(): 'light' | 'dark' | 'system'; set(theme: string): void };
}
