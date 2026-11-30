import type { ComponentLibrary } from '@app/runtime';
import { uiKitTheme } from './theme.ts';
import { uiKitThemeChoices } from '@app/runtime/ui/theme-choices';

/** The serializable manifest declaration is checked against this typed public contract. */
export const componentLibrary = {
  parameters: {
    theme: { type: 'choice', label: 'Theme', options: uiKitThemeChoices, default: uiKitTheme.defaultTheme },
    // Shown in Settings only while Accent is chosen.
    accentColor: { type: 'color', label: 'Accent color', default: uiKitTheme.accentColor, when: { theme: 'accent' } },
  },
} as const satisfies ComponentLibrary;
