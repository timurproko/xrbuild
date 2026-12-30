import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { assertWritablePath } from './project-access.ts';
import { replaceFile } from './projects.ts';
import { HttpError } from './http.ts';
import { HAND_APPEARANCE_DEFAULTS, handProfile, type HandProfile } from '@app/runtime/core';
import { type HandProvider, type HandProviderKey, type HandRegistry } from './hand-providers.ts';
import { handAvailability } from '../ui/shared/models/hand-availability.ts';

export type HandContext = 'native' | 'webxr';
export interface HandsState { exists: boolean; provider: HandProviderKey | null; revision: string; raw: Record<string, unknown>; profile: HandProfile }
const FILE = 'config/hands/profile.json', MAX_BYTES = 16384;
export const validHandProviderKey = (v: unknown): v is HandProviderKey => !!v && typeof v === 'object' && !Array.isArray(v)
  && Object.keys(v).every(k => k === 'owner' || k === 'id')
  && typeof (v as HandProviderKey).owner === 'string' && /^(core|(?:bundled|workspace):[a-zA-Z0-9][a-zA-Z0-9._-]*)$/.test((v as HandProviderKey).owner)
  && typeof (v as HandProviderKey).id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test((v as HandProviderKey).id);
const hash = (bytes: Buffer | null) => createHash('sha256').update(bytes ?? 'missing').digest('hex');
const LOOKS = 3;
/**
 * Reads a Hands state file, or null when it is missing. Its save renames a new file over it, so a read can inspect one file
 * and open the next: the Hands page's cards read every second while another card saves. Such a read looks again, repeating
 * `check` and the link refusal, instead of failing. Saves of one file are serialized by its lock, so a save overtakes a read
 * at most once; only a file that keeps changing fails the read.
 */
export async function readHandsFile(file: string, label: string, limit: number, check: () => void): Promise<Buffer | null> {
  for (let look = 1; ; look++) {
    check();
    const stat = await fs.lstat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!stat) return null;
    if (!stat.isFile() || stat.size > limit) throw new HttpError(409, `${label} is unsafe or oversized`);
    const handle = await fs.open(file, 'r');
    try {
      const opened = await handle.stat();
      if (opened.ino === stat.ino && opened.dev === stat.dev && opened.nlink === 1) {
        const buffer = Buffer.alloc(limit + 1); let size = 0;
        while (size < buffer.length) { const r = await handle.read(buffer, size, buffer.length - size, null); if (!r.bytesRead) break; size += r.bytesRead; }
        if (size > limit) throw new HttpError(409, `${label} is oversized`);
        return buffer.subarray(0, size);
      }
    } finally { await handle.close(); }
    if (look === LOOKS) throw new HttpError(409, `${label} changed while opening`);
  }
}
export async function readHandsState(core: string, workspace: string): Promise<HandsState> {
  const file = path.join(workspace, FILE);
  const bytes = await readHandsFile(file, 'Hands profile', MAX_BYTES, () => assertWritablePath(core, workspace, file));
  if (!bytes) return { exists: false, provider: null, revision: hash(null), raw: {}, profile: handProfile() };
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(bytes.toString('utf8')); } catch { throw new HttpError(409, 'Hands profile contains invalid JSON; review config/hands/profile.json'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== 1 || raw.scope !== path.resolve(workspace)
    || raw.provider !== null && !validHandProviderKey(raw.provider)) throw new HttpError(409, 'Hands profile is invalid or belongs to another workspace');
  let profile: HandProfile;
  try { profile = handProfile(raw); } catch (error) { throw new HttpError(409, `Hands profile: ${(error as Error).message}`); }
  return { exists: true, provider: raw.provider as HandProviderKey | null, revision: hash(bytes), raw, profile };
}
export async function saveHandsState(core: string, workspace: string, provider: unknown, revision: unknown, write = writeHandsState): Promise<HandsState> {
  if (provider !== null && !validHandProviderKey(provider)) throw new HttpError(400, 'A valid hand provider identity is required');
  return write(core, workspace, revision, () => ({ provider }));
}
export async function saveHandAdjustments(core: string, workspace: string, value: unknown, revision: unknown, initialProvider: HandProviderKey | null = null, write = writeHandsState): Promise<HandsState> {
  let profile: HandProfile;
  try { profile = handProfile(value); } catch (error) { throw new HttpError(400, (error as Error).message); }
  return write(core, workspace, revision, state => ({ provider: state.exists ? state.provider : initialProvider,
    offsetMm: profile.offsetMm, sizeFactor: profile.sizeFactor,
    appearance: { ...Object.fromEntries(Object.entries(state.raw.appearance as object ?? {}).filter(([k]) => !Object.hasOwn(HAND_APPEARANCE_DEFAULTS, k))), ...profile.appearance } }));
}
export async function writeHandsState(core: string, workspace: string, revision: unknown, update: (state: HandsState) => Record<string, unknown>): Promise<HandsState> {
  if (typeof revision !== 'string') throw new HttpError(400, 'Hands profile revision required');
  const file = path.join(workspace, FILE), lock = `${file}.lock`, temp = `${file}.${randomUUID()}.tmp`;
  assertWritablePath(core, workspace, file);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const lease = await fs.open(lock, 'wx', 0o600).catch((e: NodeJS.ErrnoException) => { if (e.code === 'EEXIST') throw new HttpError(409, 'Hands profile lock exists; verify its writer stopped before recovery'); throw e; });
  try {
    const state = await readHandsState(core, workspace);
    if (state.revision !== revision) throw new HttpError(409, 'Hands profile changed; reload before saving');
    const content = JSON.stringify({ ...state.raw, version: 1, scope: path.resolve(workspace), ...update(state) }, null, 2);
    if (Buffer.byteLength(content) > MAX_BYTES) throw new HttpError(409, 'Hands profile is oversized');
    assertWritablePath(core, workspace, temp);
    await fs.writeFile(temp, content, { flag: 'wx', mode: 0o600 });
    await replaceFile(temp, file, async (from, to) => {
      // A Windows reader can delay replacement; an edit made during that wait must still win.
      if ((await readHandsState(core, workspace)).revision !== revision) throw new HttpError(409, 'Hands profile changed before saving');
      assertWritablePath(core, workspace, from);
      assertWritablePath(core, workspace, to);
      await fs.rename(from, to);
    });
    return await readHandsState(core, workspace);
  } finally {
    try { await fs.rm(temp, { force: true }); }
    finally { await lease.close(); await fs.unlink(lock); }
  }
}
export function selectedHandProvider(state: HandsState, registry: HandRegistry, context: HandContext): { key: HandProviderKey | null; initial: boolean } {
  if (state.exists) return { key: state.provider, initial: false };
  const real = registry.providers.filter(p => p.available && p.purpose === 'tracked' && p.transport === context);
  return { key: real.length === 1 ? { owner: real[0].owner, id: real[0].id } : null, initial: real.length === 1 };
}
/** `skipped`: Hand input was asked for but its provider does not run on this platform, so the run goes without it. */
export interface HandResolution { inputs: string[]; input: string; source: HandProvider | null; policy: 'off' | 'native' | 'webxr'; skipped?: string }
export function resolveHandInput(inputs: string[], state: HandsState, registry: HandRegistry, context: HandContext): HandResolution {
  const browser = inputs.filter(n => n === 'mouse' || n === 'keyboard');
  if (!inputs.some(n => !['mouse', 'keyboard', 'none', ''].includes(n))) return { inputs: browser, input: 'none', source: null, policy: 'off' };
  // One shared rule (also used by the panel UI) decides availability from the provider's declared platform.
  const availability = handAvailability(state, registry.providers, context);
  if (!availability.available) {
    // A Desktop-only provider never fails a browser run: the browser simply runs without Hand and says why.
    if (context === 'webxr' && availability.mismatch) return { inputs: browser, input: 'none', source: null, policy: 'off', skipped: availability.reason };
    throw new HttpError(409, availability.reason);
  }
  const source = availability.provider!;
  return { inputs: [...browser, ...(source.runtimeName ? [source.runtimeName] : [])], input: source.runtimeName ?? 'none', source, policy: source.transport };
}
/**
 * A headset build: WebXR hands are the headset's own input, so Hand resolves to the core WebXR source whatever the
 * Input list and the Hands preset say, unless the app turns hands off for the headset. Never reads or writes Hands state.
 */
export function resolveHeadsetInput(inputs: string[], hands: boolean, registry: Pick<HandRegistry, 'providers'>): HandResolution {
  const browser = inputs.filter(n => n === 'mouse' || n === 'keyboard');
  const source = hands ? registry.providers.find(p => p.owner === 'core' && p.id === 'webxr' && p.transport === 'webxr') ?? null : null;
  return source ? { inputs: browser, input: source.runtimeName ?? 'none', source, policy: 'webxr' } : { inputs: browser, input: 'none', source: null, policy: 'off' };
}
/** Only explicit actions pin an inferred default. A concurrent choice must be re-read, never overwritten. */
export async function prepareHandInput(core: string, workspace: string, registry: HandRegistry, inputs: string[], context: HandContext): Promise<HandResolution> {
  let state = await readHandsState(core, workspace);
  const resolved = resolveHandInput(inputs, state, registry, context);
  if (resolved.source && !state.exists) {
    state = await saveHandsState(core, workspace, { owner: resolved.source.owner, id: resolved.source.id }, state.revision);
    return resolveHandInput(inputs, state, registry, context);
  }
  return resolved;
}
