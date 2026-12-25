// Run presets the panel ships. They are listed before a workspace's own presets of their platform whether or not the workspace
// has stored anything, and they are read-only: never renamed, deleted, reordered or overwritten, only applied or duplicated.
// Headset has one per shipped controller schema of the runtime (Default, Left-handed mirror, Trigger only). Each carries that
// schema's bindings and leaves the block's other values unset, so applying it is a whole Run choice: the bindings with the
// block's defaults.
import { BUILT_IN_SCHEMAS } from '@app/runtime';
import { parsePortableRunValues, type PortableRunValues, type RunPlatform } from './portable-run-values.ts';

export interface BuiltInRunPreset<P extends RunPlatform = RunPlatform> { id: string; name: string; values: PortableRunValues<P>; builtIn: true }

/** A shipped preset's id; a stored preset's is `r-<uuid>`, so the two never meet. */
export const BUILT_IN_RUN_PRESET_ID = /^builtin:[a-z0-9-]{1,40}$/;

const LISTS: { [P in RunPlatform]: readonly BuiltInRunPreset<P>[] } = {
  browser: [],
  desktop: [],
  // Checked as any stored value is, so a shipped schema the value rules refuse fails here and not in a person's working copy.
  headset: BUILT_IN_SCHEMAS.map(schema => Object.freeze({ id: `builtin:${schema.id}`, name: schema.name, values: parsePortableRunValues('headset', { controllers: schema.bindings }), builtIn: true as const })),
};

/** The platform's shipped presets, in menu order. */
export const builtInRunPresets = <P extends RunPlatform>(platform: P): readonly BuiltInRunPreset<P>[] => LISTS[platform] as readonly BuiltInRunPreset<P>[];
/** The platform's shipped preset with this id, if it is one. */
export const builtInRunPreset = <P extends RunPlatform>(platform: P, id: string): BuiltInRunPreset<P> | undefined => builtInRunPresets(platform).find(preset => preset.id === id);
