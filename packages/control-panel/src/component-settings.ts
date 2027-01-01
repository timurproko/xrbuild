import { isDeepStrictEqual } from 'node:util';
import { discoverProjectCatalog } from './extension-catalog.ts';
import type { Manifest } from './projects.ts';
import { componentMetadataErrors, componentValueValid, resolveComponentGroups, type ComponentGroup } from '@app/runtime/core';

async function projectLibraries(core: string, workspace: string, projects: string) {
  const catalog = await discoverProjectCatalog(core, workspace, projects);
  return new Map(catalog.projects.flatMap(record => {
    const m = record.project.manifest;
    return m && !record.project.errors.length ? [[record.key, m] as const] : [];
  }));
}

export async function projectComponentGroups(core: string, workspace: string, projects: string, manifest: Manifest): Promise<ComponentGroup[]> {
  if (!Object.keys(manifest.componentLibraries ?? {}).length) return [];
  return resolveComponentGroups(manifest, await projectLibraries(core, workspace, projects));
}

/** Values an app.json may still hold for a setting its library no longer declares: ignored, never an error. */
const RETIRED_VALUES: Record<string, readonly string[]> = { 'bundled:voice-assistant': ['voice'] };
const retired = (id: string, name: string) => RETIRED_VALUES[id]?.includes(name) ?? false;

export async function projectComponentErrors(core: string, workspace: string, projects: string, manifest: Manifest, previous?: Manifest | null) {
  const errors = componentMetadataErrors(manifest);
  if (errors.length || !manifest.componentLibraries && !manifest.componentSettings) return errors;
  const libraries = await projectLibraries(core, workspace, projects);
  const groups = resolveComponentGroups(manifest, libraries);
  // A missing/archived library must not lock unrelated edits. Only the complete,
  // unchanged reference and saved values are preserved; new choices still need a declaration.
  const unchangedUnavailable = (id: string) => !libraries.get(id)?.componentLibrary && !!previous?.componentLibraries?.[id]
    && isDeepStrictEqual(manifest.componentLibraries?.[id], previous.componentLibraries[id])
    && isDeepStrictEqual(manifest.componentSettings?.[id], previous.componentSettings?.[id]);
  for (const [id, values] of Object.entries(manifest.componentSettings ?? {})) {
    if (unchangedUnavailable(id)) continue;
    const group = groups.find(g => g.id === id);
    for (const [name, value] of Object.entries(values)) {
      if (retired(id, name)) continue;
      if (!componentValueValid(group?.parameters[name], value)) errors.push({ field: `componentSettings.${id}.${name}`, message: 'Choose a declared component value' });
    }
  }
  for (const [id, reference] of Object.entries(manifest.componentLibraries ?? {})) {
    if (unchangedUnavailable(id)) continue;
    if (!libraries.get(id)?.componentLibrary) {
      errors.push({ field: `componentLibraries.${id}`, message: 'Choose an available component library' });
      continue;
    }
    const group = groups.find(g => g.id === id);
    for (const [name, value] of Object.entries(reference.defaults ?? {})) {
      if (retired(id, name)) continue;
      if (!componentValueValid(group?.parameters[name], value)) errors.push({ field: `componentLibraries.${id}.defaults.${name}`, message: 'Choose a declared component default' });
    }
  }
  return errors;
}
