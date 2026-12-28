// Realistic controller models for headset builds: the vendored package `controller-profiles` (third_party/, unmodified
// upstream files and licence) staged into the built app's xr-controllers/ folder, plus our own manifest.json that maps
// each profile id to its folder, fallbacks and hands. Headset packages, publications and runs use the same verified staging.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { stageVendored, type StagedVendoredFile } from '@xr-build/vendored/stage';
import { REPO } from './env.ts';

/** The built app's folder for controller models; the runtime reads the same name (`CONTROLLER_MODELS_FOLDER`). */
export const CONTROLLER_MODELS_FOLDER = 'xr-controllers';
export const CONTROLLER_MODELS_MANIFEST = 'manifest.json';
/** The vendored package id under third_party/. */
export const CONTROLLER_PROFILES_PACKAGE = 'controller-profiles';
const HANDS = ['left', 'right'] as const;

export interface ControllerModelProfile { id: string; path: string; fallbacks: string[]; hands: ('left' | 'right')[] }
export interface ControllerModelsManifest { version: 1; profiles: ControllerModelProfile[] }

/** A relative, forward-slash path without `..`, a drive, a scheme or an empty segment. */
export function safeRelative(p: string): boolean {
  return typeof p === 'string' && p.length > 0 && !p.startsWith('/') && !/^[a-z][a-z0-9+.-]*:/i.test(p) && !p.includes('\\')
    && p.split('/').every(s => s !== '' && s !== '.' && s !== '..');
}

/** Builds the manifest from the staged `<folder>/profile.json` files (`profile.json` next to its `left.glb`/`right.glb`). */
export async function controllerModelsManifest(root: string, profileFiles: readonly string[]): Promise<ControllerModelsManifest> {
  const profiles: ControllerModelProfile[] = [];
  for (const file of [...profileFiles].sort()) {
    const folder = path.posix.dirname(file);
    if (!safeRelative(file) || !safeRelative(folder)) throw new Error(`controller profile path is not relative: ${file}`);
    const json = JSON.parse(await fs.readFile(path.join(root, ...file.split('/')), 'utf8')) as { profileId?: unknown; fallbackProfileIds?: unknown; layouts?: Record<string, unknown> };
    if (typeof json.profileId !== 'string' || !json.profileId) throw new Error(`controller profile without profileId: ${file}`);
    const fallbacks = Array.isArray(json.fallbackProfileIds) ? json.fallbackProfileIds.filter((id): id is string => typeof id === 'string') : [];
    const hands: ('left' | 'right')[] = [];
    for (const hand of HANDS) {
      if (!json.layouts || typeof json.layouts[hand] !== 'object') continue;
      if (await fs.stat(path.join(root, ...folder.split('/'), `${hand}.glb`)).then(s => s.isFile(), () => false)) hands.push(hand);
    }
    if (hands.length) profiles.push({ id: json.profileId, path: folder, fallbacks, hands });
  }
  if (!profiles.length) throw new Error('the controller-profiles package holds no profile with a model');
  return { version: 1, profiles };
}

/**
 * Stages the vendored models into `<appFolder>/xr-controllers/` and writes its manifest. Returns every written file
 * (relative to `appFolder`) with size and SHA-256. Fails, writing nothing of its own, when the package does not verify.
 */
export async function stageControllerModels(appFolder: string, { repo = REPO }: { repo?: string } = {}): Promise<StagedVendoredFile[]> {
  const destination = path.join(appFolder, CONTROLLER_MODELS_FOLDER);
  if (await fs.lstat(destination).then(() => true, () => false)) {
    throw new Error(`the app already has a "${CONTROLLER_MODELS_FOLDER}" folder; rename it to package realistic controller models`);
  }
  const staged = await stageVendored(CONTROLLER_PROFILES_PACKAGE, destination, { repo });
  const manifest = await controllerModelsManifest(destination, staged.map(f => f.path).filter(p => p.endsWith('/profile.json')));
  const bytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
  await fs.writeFile(path.join(destination, CONTROLLER_MODELS_MANIFEST), bytes, { flag: 'wx' });
  const all = [...staged, { path: CONTROLLER_MODELS_MANIFEST, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }];
  return all.map(f => ({ ...f, path: `${CONTROLLER_MODELS_FOLDER}/${f.path}` }));
}
