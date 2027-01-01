// Headset's first settings block, controller bindings included, is chosen with one Run preset menu. Controller schemas were
// chosen with a menu of their own before; this copies the schemas a workspace kept into its Headset Run presets once, so each
// stays a choice of the one menu. Apps keep their chosen schema as their own mapping until a Run value replaces it.
import fs from 'node:fs/promises';
import path from 'node:path';
import { CONTROLLER_MAPPINGS_FILE, readControllerMappings } from './controller-mappings-state.ts';
import { builtInRunPresets } from './portable-run-builtins.ts';
import { readPortableFile, replacePortableFile, type PortableFile } from './portable-run-files.ts';
import { mutatePortableRunLibrary, portableRunPresets, readPortableRunLibrary } from './portable-run-store.ts';
import { samePortableValues } from '../ui/shared/models/portable-run-adapter.ts';
import { uniquePresetName } from '../ui/shared/models/run-preset-model.ts';

/** The copy's record: present once it ran, so a copied preset the user deletes is not copied again. */
const record = (core: string, workspace: string): PortableFile =>
  ({ core, workspace, relative: 'config/run/controller-presets-copied.json', label: 'The controller preset copy record', limit: 16 * 1024 });
// The library's own bounds (portable-run-store.ts): a full list keeps what it has, and a name keeps to 40 characters.
const MAX_PRESETS = 64, NAME_MAX = 40;

/**
 * Adds a Headset Run preset for each listed schema of the workspace's store whose bindings no Headset preset carries yet,
 * built-in ones included (so the shipped schemas are never copied), named after the schema and unlike every name the menu
 * lists. A workspace without a store kept no schema: nothing is added or written. Returns the added names.
 */
export async function copyControllerSchemasToRunPresets(core: string, workspace: string): Promise<string[]> {
  const file = record(core, workspace), { bytes, revision } = await readPortableFile(file);
  if (bytes || !await fs.stat(path.join(workspace, CONTROLLER_MAPPINGS_FILE)).then(() => true, () => false)) return [];
  const added: string[] = [];
  // Each add is written over the library it read, so a preset saved meanwhile is never lost; a copy left by a stop before
  // the record was written equals its schema and is skipped the next time.
  for (const schema of (await readControllerMappings(core, workspace)).schemas.filter(s => s.owner === undefined)) {
    const library = await readPortableRunLibrary(core, workspace), list = library.lists.headset, values = { controllers: schema.bindings };
    const listed = portableRunPresets(library, 'headset');
    if ([...listed, ...builtInRunPresets('headset')].some(preset => samePortableValues(preset.values, values))) continue;
    if (list.length >= MAX_PRESETS) break;
    const name = uniquePresetName(schema.name, listed, NAME_MAX);
    await mutatePortableRunLibrary(core, workspace, 'headset', library.revision, { action: 'add', name, values });
    added.push(name);
  }
  await replacePortableFile([{ file, revision }], () => Buffer.from(`${JSON.stringify({ version: 1, added })}\n`));
  return added;
}
