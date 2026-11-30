/** Graphics-free metadata shared by author declarations and the theme registry. */
export const uiKitThemeChoices = [
  { value: 'default', label: 'Default' },
  { value: 'accent', label: 'Accent' },
  { value: 'glass', label: 'Glass' },
  { value: 'hardware', label: 'Hardware' },
] as const;
export type UiKitThemeId = typeof uiKitThemeChoices[number]['value'];
