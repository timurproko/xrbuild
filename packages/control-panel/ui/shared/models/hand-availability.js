// Where Hand input can run, decided once for the panel server (runs, previews, packages) and the panel UI (Input
// choice, Settings). A provider declares its platform with `transport`: 'native' runs on Desktop, 'webxr' in the
// browser. A Hands preset either names its provider or, before one is chosen, takes the only available tracked one.

/** Platform names as the panel shows them. */
export const HAND_PLATFORM_LABELS = Object.freeze({ native: 'Desktop', webxr: 'Browser' });

const sameProvider = (a, b) => !!a && !!b && a.owner === b.owner && a.id === b.id;

/**
 * Whether Hand input is available on `platform` ('native' | 'webxr') for a Hands preset.
 * @param {{ exists: boolean, provider: { owner: string, id: string } | null }} selection the preset's provider choice
 * @param {Array<{ owner: string, id: string, label: string, transport: string, purpose: string, available: boolean, reason: string }>} providers
 * @param {'native' | 'webxr'} platform
 * @returns {{ available: boolean, provider: object | null, reason: string, mismatch: boolean }}
 *   `mismatch` marks a usable provider that runs on another platform only.
 */
export function handAvailability(selection, providers, platform) {
  const no = (reason, provider = null, mismatch = false) => ({ available: false, provider, reason, mismatch });
  let source = null;
  if (selection?.exists) {
    const key = selection.provider;
    if (!key) return no('Hand requires a provider choice in Hands');
    source = providers.find(p => sameProvider(p, key)) ?? null;
    if (!source) return no(`Selected hand provider ${key.owner}/${key.id} is missing; choose a provider in Hands`);
  } else {
    const tracked = providers.filter(p => p.available && p.purpose === 'tracked' && p.transport === platform);
    if (tracked.length !== 1) return no('Hand requires a provider choice in Hands');
    source = tracked[0];
  }
  if (!source.available) return no(`${source.label}: ${source.reason}`, source);
  if (source.transport !== platform)
    return no(platform === 'native' ? `${source.label} is incompatible with native apps` : `${source.label} does not run in the browser`, source, true);
  return { available: true, provider: source, reason: '', mismatch: false };
}

/** Both platforms at once, for surfaces that show either. */
export const handAvailabilityByPlatform = (selection, providers) =>
  Object.fromEntries(Object.keys(HAND_PLATFORM_LABELS).map(platform => [platform, handAvailability(selection, providers, platform)]));
