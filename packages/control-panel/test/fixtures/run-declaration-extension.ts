// A synthetic public packager's entire Run contribution. No core bindings, callbacks or special consumer IDs.
// This dependency-free public entry keeps the same fixture usable in the IO-free timed set.
import { validateRunDeclaration } from '@xr-build/plugin-api/browser';

export const EXTENSION_RUN = {
  version: 1, platform: 'lantern', presets: { kind: 'lantern' }, capabilities: { debugOverlay: false },
  parameters: [
    { id: 'pulseStyle', label: 'Pulse style', control: 'dropdown', default: 'soft',
      options: [{ value: 'soft', label: 'Soft' }, { value: 'vivid', label: 'Vivid' }],
      visibleWhen: { equals: [{ param: 'pulseEnabled' }, true] } },
    { id: 'pulseEnabled', label: 'Pulse enabled', control: 'switch', default: false },
  ],
  tabs: [{ feature: 'mouse', visibleWhen: { equals: [{ param: 'pulseEnabled' }, true] } }],
};
export const extensionPlatform = 'workspace:run-extension/lantern';
export function checkedExtension(value: unknown = EXTENSION_RUN) {
  const checked = validateRunDeclaration(value);
  if (!checked.ok) throw new Error(checked.problems.join('; '));
  return checked.declaration;
}
