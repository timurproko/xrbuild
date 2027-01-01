// Runner logs keep the full operation; the dialog presents settings in the same form across checks.
export const dialogSettings = (...settings) => settings.map(([name, value]) =>
  `${name}: ${typeof value === 'boolean' ? value ? 'On' : 'Off' : value}`).join(' · ');
