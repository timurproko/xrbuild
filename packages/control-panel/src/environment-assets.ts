// The three reviewed HDR panoramas for Headset VR's Environment: the vendored package `environment-panoramas`
// (third_party/, the exact upstream files, their licence and a pinned hash for each). A Run serves them from a verified
// staged folder; a package or publication carries only the one its saved Environment selects, with the licence and notice.
import fs from 'node:fs/promises';
import path from 'node:path';
import { stageVendored, type StagedVendoredFile } from '@xr-build/vendored/stage';
import { ENVIRONMENT_FOLDER, ENVIRONMENT_PRESETS, type EnvironmentPresetId } from '@app/runtime/core';
import { REPO } from './env.ts';

/** The vendored package id under third_party/. */
export const ENVIRONMENT_PACKAGE = 'environment-panoramas';

/**
 * Stages the verified panoramas into `<appFolder>/xr-environments/` with the licence and a generated notice: every preset
 * by default (a Run), or only the `presets` a package carries. Nothing is written unless the package verifies. A `tolerant`
 * Run treats the whole catalogue as optional: when it cannot be staged it says why (`onSkip`) and stages nothing, so Color
 * and MR still start and an HDR choice keeps its last good view.
 */
export async function stageEnvironmentAssets(appFolder: string, { presets, repo = REPO, tolerant = false, onSkip }: { presets?: readonly EnvironmentPresetId[]; repo?: string; tolerant?: boolean; onSkip?: (error: Error) => void } = {}): Promise<StagedVendoredFile[]> {
  const chosen = ENVIRONMENT_PRESETS.filter(preset => !presets || presets.includes(preset.id));
  if (!chosen.length) return [];
  const destination = path.join(appFolder, ENVIRONMENT_FOLDER);
  try {
    if (await fs.lstat(destination).then(() => true, () => false)) throw new Error(`the app already has a "${ENVIRONMENT_FOLDER}" folder; rename it to package an HDR environment`);
    const staged = await stageVendored(ENVIRONMENT_PACKAGE, destination, { repo, include: chosen.map(preset => preset.file), require: chosen.map(preset => preset.file) });
    return staged.map(file => ({ ...file, path: `${ENVIRONMENT_FOLDER}/${file.path}` }));
  } catch (error) {
    if (!tolerant) throw error;
    onSkip?.(error as Error);
    return [];
  }
}
