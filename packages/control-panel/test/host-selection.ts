// The providers a manifest selects, resolved as an admitted run resolves them, for tests of the host configuration alone.
import { discoverHandProviders } from '../src/hand-providers.ts';
import { resolveAppHandPreset } from '../src/hands-presets-state.ts';
import { resolveHandInput, resolveHeadsetInput, type HandContext } from '../src/hands-state.ts';
import type { Panel } from '../src/panel.ts';
import { selectionOf, type Manifest } from '../src/projects.ts';

export async function hostSelection(panel: Panel, manifest: Manifest, context: HandContext = 'native') {
  const { repo, workspace, nativeProviders } = panel, preset = await resolveAppHandPreset(repo, workspace, manifest), selected = selectionOf(manifest);
  const hands = resolveHandInput(selected.inputs ?? [], preset.state, await discoverHandProviders(repo, workspace, nativeProviders), context);
  return { ...selected, input: hands.input, inputs: hands.inputs, handPolicy: hands.policy, handPresetId: preset.presetId, handRevision: preset.state.revision, handProfile: preset.profile, handSource: hands.source ? { owner: hands.source.owner, id: hands.source.id } : null };
}
