// Runner logs keep the full operation; the dialog presents settings in the same form across checks.
export const dialogSettings = (...settings) => settings.map(([name, value]) =>
  `${name}: ${typeof value === 'boolean' ? value ? 'On' : 'Off' : value}`).join(' · ');

export const BROWSER_VISIBLE = 'Can you see the app in the browser?';
export const UNPLUG_USB = 'Unplug the USB cable';
export const RECONNECT_USB = 'Reconnect the USB cable';
export const EYE_WIDTH_QUESTIONS = [
  ['Edges', 'Do thin edges look the same at both widths?'],
  ['Text', 'Does small text look the same at both widths?'],
  ['Hand', 'Does your hand look the same at both widths?'],
];
