// What the server decides per app beside its portable Run values: the active Run platform, and the Debug overlay switch as
// earlier versions saved it. Local to this workspace, revisioned, and never part of a preset, a manifest or a package.
import { createHash } from 'node:crypto';
import { runPlatformSeed } from '../ui/shared/models/portable-run-adapter.ts';
import { HttpError } from './http.ts';
import { isRunPlatform } from './portable-run-plugins.ts';
import { portableRunCompanion, type PortableRunAppScope, type PortableRunCompanionFile } from './portable-run-store.ts';
import type { RunPlatform } from './portable-run-values.ts';
import type { Manifest } from './projects.ts';
import { APP_AI_COMPANION } from './app-ai-settings.ts';

export interface ActiveRunSlot { platform: RunPlatform; revision: string }
/** What an app without a saved slot runs as, with the manifest values that decided it. */
export interface RunSlotSeed { platform: RunPlatform; input: string }

const choiceOf = (m: Pick<Manifest, 'target' | 'platform'> | null | undefined) => `${m?.target === 'webxr' ? 'webxr' : 'host'}:${m?.platform ?? ''}`;
/** Read-only default from the app's own saved manifest; never from a surface's projection or a browser. */
export function runSlotSeed(manifest: Pick<Manifest, 'target' | 'platform'> | null | undefined): RunSlotSeed {
  const input = choiceOf(manifest);
  return { input, platform: runPlatformSeed(input) };
}

const SLOT = {
  name: 'active-run-slot.json', label: 'The app\'s Run platform', keys: ['activeRunPlatform'],
  parse(raw) {
    if (!isRunPlatform(raw.activeRunPlatform)) throw new Error('Run platform is invalid');
    return { activeRunPlatform: raw.activeRunPlatform };
  },
} satisfies PortableRunCompanionFile;
const LOCAL = {
  name: 'run-local.json', label: 'The app\'s local Run settings', keys: ['debugOverlayEnabled'],
  parse(raw) {
    if (typeof raw.debugOverlayEnabled !== 'boolean') throw new Error('Debug overlay switch is invalid');
    return { debugOverlayEnabled: raw.debugOverlayEnabled };
  },
} satisfies PortableRunCompanionFile;
/** Every document this module keeps beside an app's working copy, for a reset after its folder was replaced. */
export const RUN_LOCAL_COMPANIONS: readonly PortableRunCompanionFile[] = [SLOT, LOCAL, APP_AI_COMPANION];
/** Until a slot is saved, its revision also covers the seed: a changed default makes the earlier view stale. */
const unsaved = (revision: string, seed: RunSlotSeed) => createHash('sha256').update(JSON.stringify(['run-slot-seed/v1', revision, seed.input, seed.platform])).digest('hex');
async function currentSlot(workspace: string, app: PortableRunAppScope, seed: RunSlotSeed) {
  const file = portableRunCompanion(workspace, app, SLOT), { value, revision } = await file.read();
  return { file, stored: revision, slot: value ? { platform: value.activeRunPlatform, revision } : { platform: seed.platform, revision: unsaved(revision, seed) } };
}
/** The app's Run platform. Reading saves nothing. */
export async function readActiveRunSlot(workspace: string, app: PortableRunAppScope, seed: RunSlotSeed): Promise<ActiveRunSlot> {
  return (await currentSlot(workspace, app, seed)).slot;
}
/** Save an explicit platform choice over the revision the person saw. */
export async function saveActiveRunSlot(workspace: string, app: PortableRunAppScope, platform: unknown, expectedRevision: unknown, seed: RunSlotSeed): Promise<ActiveRunSlot> {
  if (!isRunPlatform(platform)) throw new HttpError(400, 'Run platform is invalid');
  if (typeof expectedRevision !== 'string') throw new HttpError(400, 'Run platform revision required');
  const { file, stored, slot } = await currentSlot(workspace, app, seed);
  if (slot.revision !== expectedRevision) throw new HttpError(409, 'The app\'s Run platform changed; reload before saving');
  const saved = await file.replace(stored, { activeRunPlatform: platform });
  return { platform: saved.value.activeRunPlatform, revision: saved.revision };
}

export interface RunLocalSettings { debugOverlayEnabled: boolean; revision: string }
/**
 * The Debug overlay switch earlier versions saved here, off until it was saved on. The overlay is a Desktop Run value now
 * (`debug.overlay`); this stays the app's own choice while the values hold none, and is only ever turned Off.
 */
export async function readRunLocalSettings(workspace: string, app: PortableRunAppScope): Promise<RunLocalSettings> {
  const { value, revision } = await portableRunCompanion(workspace, app, LOCAL).read();
  return { debugOverlayEnabled: value?.debugOverlayEnabled ?? false, revision };
}
export async function saveRunLocalSettings(workspace: string, app: PortableRunAppScope, debugOverlayEnabled: unknown, expectedRevision: unknown): Promise<RunLocalSettings> {
  if (typeof debugOverlayEnabled !== 'boolean') throw new HttpError(400, 'The Debug overlay switch must be on or off');
  if (typeof expectedRevision !== 'string') throw new HttpError(400, 'Local Run settings revision required');
  const saved = await portableRunCompanion(workspace, app, LOCAL).replace(expectedRevision, { debugOverlayEnabled });
  return { debugOverlayEnabled: saved.value.debugOverlayEnabled, revision: saved.revision };
}
