import { controllerMappingLog } from './controller-mapping-document.ts';
import type { ResolvedControllerMapping } from './controller-mappings-state.ts';
import type { AdmittedRunSettings } from './run-operation-snapshot.ts';

/** The Run settings a delivery uses, for its log. */
export function deliveryLines({ settings, controllers }: { settings: AdmittedRunSettings; controllers: ResolvedControllerMapping | null }): string[] {
  const { choice, platform, selection, flat, fullscreen } = settings, name = platform[0].toUpperCase() + platform.slice(1);
  const values = settings.target.startsWith('host:') ? [selection.display, flat ? '2D' : '3D', fullscreen ? 'fullscreen' : 'windowed'] : [];
  return [`Run settings: ${[`${name}, ${choice.kind === 'preset' ? `preset "${choice.name}"` : 'Custom'}`, ...values].join(', ')}`, ...settings.notices, ...(controllers ? controllerMappingLog(controllers) : [])];
}
