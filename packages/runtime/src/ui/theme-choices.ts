/** Graphics-free metadata shared by author declarations and the theme registry. */
// Ids are stable (saved choices keep their look); labels name the styles. The Accent style is offered as Default and
// the original reference style as Classic.
export const uiKitThemeChoices = [
  { value: 'accent', label: 'Default' },
  { value: 'default', label: 'Classic' },
  { value: 'glass', label: 'Glass' },
  { value: 'hardware', label: 'Hardware' },
] as const;
export type UiKitThemeId = typeof uiKitThemeChoices[number]['value'];
