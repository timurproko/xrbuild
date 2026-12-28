// An app's Build and Publish read its packaging and publication from the panel's plugin services. While the panel reloads
// those services, or waits for a rebuild to load them, it answers them empty (`pluginServicesAbsent`): drawn as they
// come, the card would lose its platforms, package fields, Builds list and Publish tab until the services are back. Such
// an answer keeps the last facts the panel gave for that app instead; the next complete answer replaces them.
import { platformChoiceOf, type PlatformManifest } from './platform-choice.ts';

const SERVICE_FACTS = ['packaging', 'packagingChoices', 'publication', 'publicationStandalone', 'publicationDestinations'] as const;

/** The app as the panel serves it: its manifest, and the plugin-service facts it may have withheld. */
export interface ServedApp extends Partial<Record<(typeof SERVICE_FACTS)[number], unknown>> {
  manifest?: PlatformManifest | null;
  pluginServicesAbsent?: boolean;
}
export type KnownServices = Partial<Record<(typeof SERVICE_FACTS)[number], unknown>>;

/** The facts worth keeping from what the panel served for an app; null when it served them without plugin services. */
export const servicesOf = (served: ServedApp | null | undefined): KnownServices | null => served?.manifest && !served.pluginServicesAbsent
  ? Object.fromEntries(SERVICE_FACTS.filter((key) => served[key] !== undefined).map((key) => [key, served[key]])) : null;

/**
 * The app as the panel served it, with `known` facts where it came without plugin services. The app's platform may have
 * changed since `known` was kept: its packaging is the one kept for its platform now.
 */
export function withKnownServices<T extends ServedApp>(served: T | null | undefined, known: KnownServices | null | undefined): T | null | undefined {
  if (!known || !served?.manifest || !served.pluginServicesAbsent) return served;
  const packagingChoices = known.packagingChoices as Record<string, unknown> | undefined;
  return { ...served, ...known, packaging: packagingChoices?.[platformChoiceOf(served.manifest)] ?? known.packaging } as T;
}
