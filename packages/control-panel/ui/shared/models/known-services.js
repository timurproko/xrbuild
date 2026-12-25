// An app's Build and Publish read its packaging and publication from the panel's plugin services. While the panel reloads
// those services, or waits for a rebuild to load them, it answers them empty (`pluginServicesAbsent`): drawn as they
// come, the card would lose its platforms, package fields, Builds list and Publish tab until the services are back. Such
// an answer keeps the last facts the panel gave for that app instead; the next complete answer replaces them.
import { platformChoiceOf } from './platform-choice.js';

const SERVICE_FACTS = ['packaging', 'packagingChoices', 'publication', 'publicationStandalone', 'publicationDestinations'];

/** The facts worth keeping from what the panel served for an app; null when it served them without plugin services. */
export const servicesOf = (served) => served?.manifest && !served.pluginServicesAbsent
  ? Object.fromEntries(SERVICE_FACTS.filter((key) => served[key] !== undefined).map((key) => [key, served[key]])) : null;

/**
 * The app as the panel served it, with `known` facts where it came without plugin services. The app's platform may have
 * changed since `known` was kept: its packaging is the one kept for its platform now.
 */
export function withKnownServices(served, known) {
  if (!known || !served?.manifest || !served.pluginServicesAbsent) return served;
  return { ...served, ...known, packaging: known.packagingChoices?.[platformChoiceOf(served.manifest)] ?? known.packaging };
}
