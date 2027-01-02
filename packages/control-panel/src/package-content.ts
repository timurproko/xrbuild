// Operational runtime inventories. These checks are not a redistribution audit or a build-code sandbox.
import { MAX_DEBUG_OVERLAY_CARDS, validCameraOptions, validDebugWidget, type DebugOverlayConfig } from '@app/runtime/core';
import { validShortcut } from '../ui/shared/models/shortcut.ts';
import { GOVERNOR_TUNING, isGovernorTuning } from '../ui/shared/models/frame-governor-tuning.ts';
import { handProfile, type HandProfile } from '@app/runtime/core';
import { debugTopicDeclarations, packagedInputInUse, type InputInUseConfig, type PluginDebugConfig } from './debug-topic-contract.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { assertRuntimePayloadFile, readPluginPayload } from './plugin-payload.ts';
import { PANEL_DIR } from './env.ts';
import { checkedAppDataFolder } from './app-data-folder.ts';
import { checkedPackageStorage } from './package-storage.ts';
import { machineLocalValue, permitsTargetMachinePath } from './target-machine-paths.ts';
import type { ProgressSink } from './progress-report.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { isCursorScale, isCursorStyle } from '@app/runtime';
import { isAppVersion } from '@app/runtime/core';
import { privateSigningPath } from './private-signing-path.ts';
import { copyOnWorker, hashOnWorker, WORKER_BYTES } from './byte-workers.ts';

export const RUNTIME_MANIFEST = 'xrb-runtime.json';
const HOST_FILES = new Set(['app-host.exe', 'chrome_100_percent.pak', 'chrome_200_percent.pak', 'resources.pak', 'icudtl.dat', 'v8_context_snapshot.bin', 'snapshot_blob.bin', 'natives_blob.bin', 'libcef.dll', 'chrome_elf.dll', 'libEGL.dll', 'libGLESv2.dll', 'd3dcompiler_47.dll', 'dxcompiler.dll', 'dxil.dll', 'vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'vulkan-1.dll']);
const BAD_SEGMENT = /^(?:\..*|node_modules|src|source|sources|third_party|recordings|screenshots|logs|coverage|testpages|test-plugins|tests?|builds?|config|credentials?|secrets?|private|id_rsa|id_ed25519)$/i;
const BAD_FILE = /(?:\.(?:pem|key|pfx|p12|jks|keystore|pdb|lib|exp|map|log|ts|tsx|cpp|c|h|hpp|ps1|bat|cmd)$|(?:^|[-_.])(?:secret|credentials?|password|signing)(?:[-_.]|$)|^(?:app\.json|package(?:-lock)?\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|xrb-(?:project|plugins|panel|app)\.json|run\.json|(?:vite|webpack|rollup|tsconfig|jsconfig)[.-].*|build\.(?:js|mjs|cjs))$)/i;
const APP_EXTENSIONS = new Set(['.html', '.htm', '.js', '.mjs', '.css', '.json', '.wasm', '.bin', '.dat', '.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg', '.ico', '.mp3', '.mp4', '.ogg', '.opus', '.wav', '.m4a', '.aac', '.flac', '.webm', '.glb', '.gltf', '.ktx', '.ktx2', '.basis', '.hdr', '.exr', '.woff', '.woff2', '.ttf', '.otf', '.txt', '.xml', '.webmanifest', '.pdf', '.usdz']);
/** FFmpeg's pinned libraries and the two programs the panel runs beside them; they must sit together because Windows finds a program's libraries in its own folder. */
const FFMPEG_FILE = /^(?:(?:avcodec|avformat|avutil|avdevice|avfilter|swresample|swscale|postproc)-\d+\.dll|ffmpeg\.exe|ffprobe\.exe)$/i;
const LICENSE = /^(?:licen[cs]e|notice|copying|copyright)(?:[-_.][a-z0-9._-]+)?$/i;
const inside = (root: string, file: string) => { const relative = path.relative(root, file); return !relative || relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative); };
/** Files in flight in one package pass. Measured on 22,600 small files: 2 workers gave 2.0x, 4 gave 3.5x. */
export const PASS_WIDTH = 4;
/**
 * Runs `work` over `items` with at most `width` in flight, started in index order, and returns the results by index.
 * `done` hears of each result in index order, once every earlier item has finished, so progress reads as a
 * sequential pass would. After a failure no new item starts; once the items in flight settle, the error of the lowest
 * failing index is thrown, which is the one a sequential pass would have met first. On abort no new item starts, the
 * items in flight settle (closing their files), and the abort is thrown.
 */
export async function inPool<T, R>(items: readonly T[], work: (item: T, index: number) => Promise<R>, signal?: AbortSignal, done?: (result: R, index: number) => void, width = PASS_WIDTH): Promise<R[]> {
  const results = new Array<R>(items.length), finished = new Array<boolean>(items.length).fill(false), errors = new Map<number, unknown>();
  let next = 0, reported = 0;
  const worker = async () => {
    while (next < items.length && !errors.size && !signal?.aborted) {
      const index = next++;
      try { results[index] = await work(items[index], index); finished[index] = true; }
      catch (error) { errors.set(index, error); }
      while (!errors.size && reported < items.length && finished[reported]) { done?.(results[reported], reported); reported++; }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(width, items.length)) }, worker));
  if (errors.size) throw errors.get(Math.min(...errors.keys()));
  signal?.throwIfAborted();
  return results;
}
const pathPasses = new AsyncLocalStorage<Set<string>>();
export async function plainPath(file: string, allowMissing = false): Promise<string> {
  const absolute = path.resolve(file), parts = path.parse(absolute), checked = pathPasses.getStore(); let current = parts.root;
  for (const part of absolute.slice(parts.root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    const last = current === absolute;
    if (!last && checked?.has(current)) continue;
    const stat = await fs.lstat(current).catch((error: NodeJS.ErrnoException) => { if (allowMissing && error.code === 'ENOENT') return null; throw error; });
    if (!stat) continue;
    if (stat.isSymbolicLink() || stat.isFile() && stat.nlink !== 1 || !stat.isDirectory() && !stat.isFile()) throw new Error('Package paths must be regular and unlinked');
    if (!last && checked && stat.isDirectory()) checked.add(current);
  }
  return absolute;
}
/**
 * Runs one pass over many files with each ancestor directory checked once instead of for every file, then checks every
 * remembered directory again when the pass ends: a directory replaced by a link during the pass fails it, unless it was
 * swapped back before the pass ended. Each file's own path is still checked every time. A nested pass keeps its own set.
 */
export async function withPathPass<T>(work: () => Promise<T>): Promise<T> {
  const checked = new Set<string>();
  const result = await pathPasses.run(checked, work);
  for (const directory of checked) {
    const stat = await fs.lstat(directory).catch(() => null);
    if (!stat?.isDirectory() || stat.isSymbolicLink()) throw new Error('Package paths must be regular and unlinked');
  }
  return result;
}
export function portableFile(relative: unknown): asserts relative is string {
  if (typeof relative !== 'string' || relative.length > 240 || !relative || relative.includes('\\') || relative.split('/').some(part => !/^[a-zA-Z0-9_@][a-zA-Z0-9_@ .+-]*$/.test(part) || /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part) || BAD_SEGMENT.test(part)) || BAD_FILE.test(path.posix.basename(relative))) throw new Error('Package inventory contains a forbidden or nonportable path');
}
// Runtime privileges are capabilities, never manifest booleans. All structural/secret rules remain mandatory.
const SENSITIVE_SEGMENT = /^(?:\..*|node_modules|recordings|screenshots|logs|coverage|credentials?|secrets?|private|keys?|certificates?|id_rsa|id_ed25519)$/i;
const SENSITIVE_FILE = /(?:\.(?:pem|key|pfx|p12|jks|keystore|crt|cer|der)$|(?:^|[-_.])(?:secret|credentials?|password|signing)(?:[-_.]|$)|^(?:app\.json|package(?:-lock)?\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|xrb-[a-z-]+\.json|run\.json|(?:vite|webpack|rollup|tsconfig|jsconfig)[.-].*|build\.(?:js|mjs|cjs))$)/i;
export function runtimePortableFile(relative: unknown): asserts relative is string {
  if (typeof relative !== 'string' || relative.length > 240 || !relative || relative.includes('\\') || relative.split('/').some(part => !/^[a-zA-Z0-9_@][a-zA-Z0-9_@ .+-]*$/.test(part) || /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part) || SENSITIVE_SEGMENT.test(part)) || SENSITIVE_FILE.test(path.posix.basename(relative))) throw new Error('Runtime payload contains a forbidden sensitive or nonportable path');
}
export interface ContentFile { relative: string; hash: string; source?: string; /** Internal, never serialized. */ runtimeProof?: object }
export interface ContentPlan { root: string; files: ContentFile[] }
export async function digest(file: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (privateSigningPath(file)) throw new Error('Private signing material is not a package input');
  await plainPath(file);
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('Package input must be a regular unlinked file');
    let hex: string;
    if (stat.size > WORKER_BYTES) hex = await hashOnWorker(handle.fd, 0, Infinity, signal);
    else {
      const hash = createHash('sha256');
      for await (const bytes of handle.createReadStream({ autoClose: false })) { signal?.throwIfAborted(); hash.update(bytes); }
      hex = hash.digest('hex');
    }
    const after = await handle.stat();
    if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.nlink !== 1) throw new Error('Package input changed during reading');
    return hex;
  } finally { await handle.close(); }
}
async function planPass(root: string, files: string[]): Promise<ContentPlan> {
  await plainPath(root);
  if (!(await fs.lstat(root)).isDirectory()) throw new Error('Package source must be a directory');
  if (new Set(files.map(file => file.toLowerCase())).size !== files.length) throw new Error('Package inventory paths must be unique');
  const result: ContentFile[] = [];
  for (const relative of files.sort()) { portableFile(relative); result.push({ relative, hash: await digest(path.join(root, relative)) }); }
  return { root: await fs.realpath(root), files: result };
}
function plan(...args: Parameters<typeof planPass>) { return withPathPass(() => planPass(...args)); }
async function walk(root: string, prefix = '', omitRootMetadata = false): Promise<string[]> {
  const result: string[] = [];
  await plainPath(path.join(root, prefix));
  for (const name of (await fs.readdir(path.join(root, prefix))).sort()) {
    const relative = prefix ? `${prefix}/${name}` : name;
    if (!prefix && omitRootMetadata && ['app.json', 'xrb-project.json', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'].includes(name)) continue;
    portableFile(relative); const file = path.join(root, relative); await plainPath(file);
    if ((await fs.lstat(file)).isDirectory()) result.push(...await walk(root, relative)); else result.push(relative);
  }
  return result;
}
/** The host pins its browser locale (native/host/src/main.cpp sets en-US), so only that locale and its gendered
 * variants ship. The other locales would never load, and their identical 18-byte variants (165 per package) exhaust
 * the 1024 hard links a Windows file allows on station agents that link every installed version to one cached file. */
export const HOST_LOCALE = 'en-US';
const HOST_LOCALE_FILE = new RegExp(`^${HOST_LOCALE}(?:_[A-Z]+)?\\.pak$`);
async function hostContentPass(root: string): Promise<ContentPlan> {
  await plainPath(root);
  const files: string[] = [];
  for (const name of await fs.readdir(root)) {
    const file = path.join(root, name);
    if (HOST_FILES.has(name) || FFMPEG_FILE.test(name) || LICENSE.test(name)) {
      await plainPath(file); if (!(await fs.lstat(file)).isFile()) throw new Error('Host runtime file is not regular'); files.push(name);
    } else if (name === 'locales') {
      await plainPath(file);
      for (const locale of await fs.readdir(file)) {
        if (!HOST_LOCALE_FILE.test(locale)) continue;
        files.push(`locales/${locale}`);
      }
    } else if (name.toLowerCase() === 'licenses' || name === 'ffmpeg') {
      const notices = await walk(root, name);
      if (notices.some(notice => !/\.(?:txt|md|html)$/i.test(notice))) throw new Error('Runtime license directory contains unexpected files');
      files.push(...notices);
    }
  }
  if (!files.includes('app-host.exe')) throw new Error('the host runtime has no app-host.exe');
  return plan(root, files);
}
export function hostContent(...args: Parameters<typeof hostContentPass>) { return withPathPass(() => hostContentPass(...args)); }
export interface PluginPayloadContext { sourceRoot: string; dependencyRoot: string }
export async function pluginContent(root: string, context?: PluginPayloadContext, log: (message: string) => void = () => {}): Promise<ContentPlan> {
  await plainPath(root);
  const file = path.join(root, RUNTIME_MANIFEST), stat = await fs.lstat(file).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  let files: string[];
  if (stat) {
    await plainPath(file);
    if (!stat.isFile() || stat.size > 65536) throw new Error('Invalid plugin runtime inventory');
    let value: any;
    const handle = await fs.open(file, 'r');
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== 1) throw new Error();
      const bytes = Buffer.alloc(65537); let size = 0;
      while (size < bytes.length) { const read = await handle.read(bytes, size, bytes.length - size, null); if (!read.bytesRead) break; size += read.bytesRead; }
      if (size > 65536) throw new Error();
      value = JSON.parse(bytes.subarray(0, size).toString('utf8'));
    } catch { throw new Error('Invalid plugin runtime inventory'); } finally { await handle.close(); }
    if (value?.version === 2) return readPluginPayload(root, value, context);
    log(`${root}: legacy version 1 runtime inventory; migrate to version 2`);
    if (!value || value.version !== 1 || Object.keys(value).some(key => !['version', 'files'].includes(key)) || !Array.isArray(value.files) || !value.files.length || value.files.length > 1024) throw new Error('Invalid plugin runtime inventory');
    files = value.files;
  } else {
    const legacy = path.join(context?.sourceRoot ?? path.dirname(root), 'xrb-runtime.cmake');
    const include = await fs.readFile(await plainPath(legacy, true), 'utf8').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    if (include !== null) {
      const match = /^\s*set\(XRB_RUNTIME_FILES\s+([\s\S]*?)\)\s*$/.exec(include);
      if (!match || /[$;()]/.test(match[1])) throw new Error(`${legacy}: only a literal XRB_RUNTIME_FILES list is supported; migrate to version 2`);
      files = match[1].match(/"[^"]+"|[^\s]+/g)?.map(file => file.replace(/^"|"$/g, '')) ?? [];
      log(`${root}: legacy runtime include file; migrate to version 2`);
    } else {
      files = (await fs.readdir(root)).filter(name => /\.dll$/i.test(name) || LICENSE.test(name));
      log(`${root}: legacy implicit DLL inventory; migrate to version 2`);
    }
  }
  if (!files.some(name => typeof name === 'string' && /\.dll$/i.test(name))) throw new Error('Selected plugin runtime has no declared DLL');
  return plan(root, files);
}
async function appContentPass(root: string, staticProjectRoot = false): Promise<ContentPlan> {
  const files = await walk(root, '', staticProjectRoot);
  if (!files.includes('index.html')) throw new Error('Package app has no index.html');
  const unsupported = files.find(file => !APP_EXTENSIONS.has(path.posix.extname(file).toLowerCase()) && !LICENSE.test(path.posix.basename(file)));
  if (unsupported) throw new Error(`Built app contains an unsupported distributable file: ${unsupported}`);
  return plan(root, files);
}
export function appContent(...args: Parameters<typeof appContentPass>) { return withPathPass(() => appContentPass(...args)); }
export function assertDebugAssets(app: ContentPlan, debug?: DebugOverlayConfig) {
  const files = app.files.map(file => file.relative).filter(file => /^(?:xrb|app)-debug\//i.test(file)).sort();
  const root = debug ? portableDebugConfig(debug).module.slice(2, -'/cards.mjs'.length) : '';
  // Existing frozen bundles predate portable controls; new staging always includes the new asset.
  const expected = debug ? [`${root}/cards.mjs`, `${root}/charts/index.js`, `${root}/client.mjs`, ...(files.includes(`${root}/dom-controls.mjs`)?[`${root}/dom-controls.mjs`]:[]), `${root}/topic-sources.mjs`] : [];
  if (JSON.stringify(files) !== JSON.stringify(expected)) throw new Error('Package debug files disagree with the frozen configuration');
}

export async function debugContent(cardsDir: string, chartsDir: string) {
  const cards = await plan(cardsDir, ['cards.mjs', 'client.mjs', 'topic-sources.mjs']);
  const controls = path.join(PANEL_DIR,'ui/design-system/enhancers/dom-controls.js');
  cards.files.push({ relative:'dom-controls.mjs',source:controls,hash:await digest(controls) });
  return { cards, charts: await plan(chartsDir, ['index.js']) };
}

/** Strict portable shape: never copy launch URLs, local paths or incidental workspace metadata. */
export function portableDebugConfig(value: DebugOverlayConfig): DebugOverlayConfig {
  const root = value?.module === './app-debug/cards.mjs' ? './app-debug' : './xrb-debug';
  if (!value || value.module !== `${root}/cards.mjs` || value.charts !== `${root}/charts/index.js` || !validShortcut(value.shortcut)) throw new Error('Invalid portable debug configuration');
  const preset = value.preset, overlay = preset?.overlay ?? { position: 'top', opacity: .7, size: 'medium' };
  if (!Array.isArray(preset?.cards) || preset.cards.length > MAX_DEBUG_OVERLAY_CARDS || !preset.cards.every(validDebugWidget) || new Set(preset.cards.map(widget => typeof widget === 'string' ? widget : widget.id)).size !== preset.cards.length || preset.camera !== undefined && !validCameraOptions(preset.camera) ||
    overlay.align !== undefined && !['center','left','right'].includes(overlay.align) || overlay.toolbar !== undefined && !['top','bottom'].includes(overlay.toolbar) || !['top', 'bottom', 'left', 'right', 'center', 'fill'].includes(overlay.position) || !['small', 'medium', 'large'].includes(overlay.size) || typeof overlay.opacity !== 'number' || !Number.isFinite(overlay.opacity) || overlay.opacity < 0 || overlay.opacity > 1) throw new Error('Invalid portable debug preset');
  if (preset.id !== undefined && (typeof preset.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(preset.id)) || preset.name !== undefined && (typeof preset.name !== 'string' || !preset.name.trim() || preset.name.length > 60 || /[\x00-\x1f\x7f]/.test(preset.name))) throw new Error('Invalid portable debug preset identity');
  return { shortcut: value.shortcut, module: value.module, charts: value.charts, preset: { ...(preset.id !== undefined ? { id: preset.id } : {}), ...(preset.name !== undefined ? { name: preset.name } : {}), cards: structuredClone(preset.cards), ...(preset.camera ? { camera: { ...preset.camera } } : {}), overlay: { position: overlay.position === 'fill' ? 'center' : overlay.position, opacity: overlay.opacity, size: overlay.size, ...(overlay.align !== undefined ? {align:overlay.align} : {}), ...(overlay.toolbar !== undefined ? {toolbar:overlay.toolbar} : {}) } } };
}

export async function iconContent(file: string) { await plainPath(file); return digest(file); }
export async function assertPackageDestination(folder: string, sources: string[]) {
  await plainPath(folder, true);
  const target = path.resolve(folder);
  // A source inside another listed source needs no check of its own: the folder and both sources' paths share that
  // listed ancestor's chain, so the folder overlaps the inner source only if it overlaps the outer one. Each file's own
  // path is still checked as regular and unlinked when it is hashed and copied.
  const roots: string[] = [];
  for (const source of [...new Set(sources.map(source => path.resolve(source)))].sort((a, b) => a.length - b.length)) if (!roots.some(root => inside(root, source))) roots.push(source);
  for (const source of roots) {
    const canonical = await plainPath(source);
    if (inside(canonical, target) || inside(target, canonical)) throw new Error('Package output must not overlap its inputs');
  }
}
/** Copies a plan's files and re-checks them; `progress` only hears of each finished file and its size. */
async function copyContentPass(content: ContentPlan, destination: string, signal?: AbortSignal, progress?: ProgressSink) {
  await plainPath(destination, true); await fs.mkdir(destination, { recursive: true });
  await inPool(content.files, file => {
    assertRuntimePayloadFile(file);
    return checkedCopy(file.source ?? path.join(content.root, file.relative), path.join(destination, file.relative), file.hash, signal);
  }, signal, (size, index) => progress?.add(size, content.files[index].relative));
}
/**
 * Copies one file with a single read of its source: the bytes read are hashed and written, so the copy is exactly what
 * was hashed. The source must be regular and unlinked and keep its size and mtime while it is read, its hash must be the
 * resolved SHA-256, and the new copy is then digested once by content. Returns the copied size.
 */
export async function checkedCopy(source: string, target: string, expected: string, signal?: AbortSignal): Promise<number> {
  signal?.throwIfAborted();
  if (privateSigningPath(source)) throw new Error('Private signing material is not a package input');
  await plainPath(source); await plainPath(target, true); await fs.mkdir(path.dirname(target), { recursive: true });
  const input = await fs.open(source, 'r');
  let size: number, hash: string;
  try {
    const before = await input.stat();
    if (!before.isFile() || before.nlink !== 1) throw new Error('Package input must be a regular unlinked file');
    const output = await fs.open(target, 'wx');
    try {
      if (before.size > WORKER_BYTES) hash = (await copyOnWorker(input.fd, output.fd, signal)).hash;
      else {
        const digester = createHash('sha256'), buffer = Buffer.allocUnsafe(256 * 1024);
        for (;;) {
          signal?.throwIfAborted();
          const { bytesRead } = await input.read(buffer, 0, buffer.length, null);
          if (!bytesRead) break;
          digester.update(buffer.subarray(0, bytesRead));
          for (let written = 0; written < bytesRead;) written += (await output.write(buffer, written, bytesRead - written)).bytesWritten;
        }
        hash = digester.digest('hex');
      }
    } finally { await output.close(); }
    const after = await input.stat();
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.nlink !== 1) throw new Error('Package inputs changed during copying');
    size = before.size;
  } finally { await input.close(); }
  if (hash !== expected) throw new Error('Package inputs changed before copying');
  if (await digest(target, signal) !== expected) throw new Error('Package inputs changed during copying');
  return size;
}
export function copyContent(...args: Parameters<typeof copyContentPass>) { return withPathPass(() => copyContentPass(...args)); }
async function verifyContentPass(content: ContentPlan, signal?: AbortSignal, progress?: ProgressSink) {
  await inPool(content.files, async file => {
    assertRuntimePayloadFile(file);
    const source = file.source ?? path.join(content.root, file.relative);
    if (await digest(source, signal) !== file.hash) throw new Error('Package input changed during staging');
    return progress ? (await fs.stat(source)).size : 0;
  }, signal, (size, index) => progress?.add(size, content.files[index].relative));
}
export function verifyContent(...args: Parameters<typeof verifyContentPass>) { return withPathPass(() => verifyContentPass(...args)); }
/** The files and bytes a plan will copy, from the file system's sizes, before anything is read. */
async function contentSizePass(content: ContentPlan) {
  let bytes = 0;
  // A missing file adds nothing here; copying reports it with its usual error.
  for (const file of content.files) bytes += await fs.stat(file.source ?? path.join(content.root, file.relative)).then(stat => stat.size, () => 0);
  return { files: content.files.length, bytes };
}
export function contentSize(...args: Parameters<typeof contentSizePass>) { return withPathPass(() => contentSizePass(...args)); }

/**
 * The fingerprint `stagedContentFingerprint` computes for a tree whose walk found exactly these entries: each relative path
 * maps to 'd' for a directory or to the file's SHA-256. The same order, separators and hashes, without reading a file.
 */
export function entriesFingerprint(entries: ReadonlyMap<string, string>): string {
  const children = new Map<string, string[]>();
  for (const relative of entries.keys()) {
    const cut = relative.lastIndexOf('/'), parent = cut < 0 ? '' : relative.slice(0, cut);
    if (parent && entries.get(parent) !== 'd') throw new Error('Tree entries name a file inside a missing directory');
    let names = children.get(parent); if (!names) children.set(parent, names = []);
    names.push(relative.slice(cut + 1));
  }
  const hash = createHash('sha256');
  const visit = (relative: string) => {
    for (const name of (children.get(relative) ?? []).sort()) {
      const next = relative ? `${relative}/${name}` : name, value = entries.get(next)!;
      hash.update(`${next}\0${value === 'd' ? 'd' : 'f'}\0`);
      if (value === 'd') visit(next); else hash.update(value);
    }
  };
  visit(''); return hash.digest('hex');
}
/** Fingerprint staged bytes/membership, including only the metadata generated by the packager. */
async function stagedContentFingerprintPass(root: string, signal?: AbortSignal, progress?: ProgressSink): Promise<string> {
  // Walk in sorted order, digest the files in a bounded pool, then hash the entries in walk order.
  const steps: { next: string; file?: string; size: number }[] = [];
  const visit = async (directory: string, relative = '') => {
    await plainPath(directory);
    for (const name of (await fs.readdir(directory)).sort()) {
      signal?.throwIfAborted();
      const file = path.join(directory, name), next = relative ? `${relative}/${name}` : name;
      await plainPath(file); const stat = await fs.lstat(file);
      if (stat.isDirectory()) { steps.push({ next, size: 0 }); await visit(file, next); }
      else steps.push({ next, file, size: stat.size });
    }
  };
  await visit(root);
  const files = steps.filter(step => step.file);
  const digests = await inPool(files, step => digest(step.file!, signal), signal, (_digest, index) => progress?.add(files[index].size, files[index].next));
  const hash = createHash('sha256'); let next = 0;
  for (const step of steps) {
    hash.update(`${step.next}\0${step.file ? 'f' : 'd'}\0`);
    if (step.file) hash.update(digests[next++]);
  }
  return hash.digest('hex');
}
export function stagedContentFingerprint(...args: Parameters<typeof stagedContentFingerprintPass>) { return withPathPass(() => stagedContentFingerprintPass(...args)); }

/** Only selected provider configuration; do not ship incidental project state. */
export function portableHostConfig(o: { targetMachinePaths?: object; handProfile?: HandProfile; plugins: string[]; selection: { input: string; inputs?: string[]; display: string; platform: string; handProfile?: HandProfile }; config?: { input: string; inputs?: string[]; display: string; platform: string; plugins: Record<string, unknown>; handProfile?: HandProfile; debugTopics?: PluginDebugConfig; inUse?: InputInUseConfig; debug?: DebugOverlayConfig } }) {
  if (!o.config) throw new Error('the desktop package needs the effective host configuration');
  const selection = o.selection, selected = new Set([selection.input, ...(selection.inputs ?? []), selection.display, selection.platform].filter(Boolean));
  for (const id of selected) if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(id)) throw new Error('Invalid package provider identity');
  const builtins = new Set(['desktop', 'none', 'replay', 'simulated', 'mouse', 'keyboard']);
  const expected = [...selected].filter(id => !builtins.has(id)).sort();
  if (JSON.stringify([...new Set(o.plugins)].sort()) !== JSON.stringify(expected) || new Set(o.plugins).size !== o.plugins.length) throw new Error('Packaged plugins must exactly match selected providers');
  if (o.config.input !== selection.input || o.config.display !== selection.display || o.config.platform !== selection.platform || JSON.stringify(o.config.inputs ?? []) !== JSON.stringify(selection.inputs ?? [])) throw new Error('Package configuration disagrees with provider selection');
  const inspect = (value: unknown, depth = 0, provider = '', key = ''): unknown => {
    if (depth > 8) throw new Error('Package configuration is too deeply nested');
    if (value === null || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      if (value.length > 4096 || machineLocalValue(value) && !(depth === 1 && permitsTargetMachinePath(o.targetMachinePaths, provider, key, value))) throw new Error('Package configuration contains a machine-local path');
      return value;
    }
    if (Array.isArray(value)) { if (value.length > 128) throw new Error('Oversized package configuration'); return value.map(item => inspect(item, depth + 1, provider)); }
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => {
      if (/secret|password|token|credential|signing|certificate|private.?key|record|^args$/i.test(key) || /^(?:file|path|dir|directory)$/i.test(key) && !(depth === 0 && permitsTargetMachinePath(o.targetMachinePaths, provider, key, item))) throw new Error('Package configuration contains private or machine-local state');
      return [key, inspect(item, depth + 1, provider, key)];
    }));
    throw new Error('Package configuration must contain portable JSON values');
  };
  const plugins = Object.fromEntries(Object.entries(o.config.plugins).filter(([key]) => selected.has(key)).map(([key, value]) => [key, inspect(value, 0, key)]));
  const debugTopics: PluginDebugConfig = {};
  for (const [provider, entry] of Object.entries(o.config.debugTopics ?? {})) {
    if (!selected.has(provider)) continue;
    const checked = debugTopicDeclarations(entry.id, entry.topics);
    if (checked.debugWarnings.length) throw new Error('Invalid packaged debug topics');
    debugTopics[provider] = { id: entry.id, topics: checked.debugTopics };
  }
  const inUse = packagedInputInUse(o.config.inUse, new Set([selection.input, ...(selection.inputs ?? [])]));
  // How the package starts (its Run preset's 2D view and camera) and the desktop fallback when its display is missing.
  const desktop = o.config.plugins.desktop as Record<string, unknown> | undefined;
  const start = o.config as { view?: unknown; cameraProjection?: unknown; displayFallback?: unknown; cursor?: unknown; cursorScale?: unknown; appVersion?: unknown; dataFolder?: unknown; packageStorage?: unknown; frameGovernor?: unknown; microphone?: unknown };
  let packageStorage;
  if (start.packageStorage !== undefined) {
    if (!start.packageStorage || typeof start.packageStorage !== 'object' || Array.isArray(start.packageStorage)) throw new Error('Invalid package storage contract');
    const storage = start.packageStorage as Record<string, unknown>;
    if (storage.version !== 1 || !Object.hasOwn(storage, 'domain') || start.dataFolder !== undefined) throw new Error('Invalid package storage contract');
    packageStorage = checkedPackageStorage(storage.domain, storage.packageId);
  }
  const startup = { ...(start.view === '2d' || start.view === '3d' ? { view: start.view } : {}), ...(start.cameraProjection === 'perspective' || start.cameraProjection === 'orthographic' ? { cameraProjection: start.cameraProjection } : {}),
    ...(start.displayFallback === 'desktop' && selection.display !== 'desktop' ? { displayFallback: 'desktop' } : {}),
    // The app's cursor style and scale (Runtime > Mouse), so the packaged app starts with them.
    ...(isCursorStyle(start.cursor) ? { cursor: start.cursor } : {}), ...(isCursorScale(start.cursorScale) ? { cursorScale: start.cursorScale } : {}),
    // The saved Sync render with tracking (frame-rate governor) choices survive packaging whatever display is selected: the desktop block is
    // dropped for other providers, so its off switch and stepper values are carried at the top level, where the host reads them too.
    ...(start.frameGovernor === false || desktop?.frameGovernor === false ? { frameGovernor: false as const } : {}),
    ...Object.fromEntries(GOVERNOR_TUNING.flatMap(setting => {
      const value = desktop?.[setting.key] ?? (start as Record<string, unknown>)[setting.key];
      return isGovernorTuning(setting, value) ? [[setting.key, value]] : [];
    })),
    // The package version it is built with, for the app to show (host info `appVersion`).
    ...(isAppVersion(start.appVersion) ? { appVersion: start.appVersion } : {}),
    // An app declaring Voice Assistant may open the microphone in the packaged host too.
    ...(start.microphone === true ? { microphone: true as const } : {}),
    // The shared folder the host keeps its data in, read before the rest of app.json (a name that does not check fails the build).
    ...(start.dataFolder !== undefined ? { dataFolder: checkedAppDataFolder(start.dataFolder) } : {}),
    ...(packageStorage ? { packageStorage } : {}) };
  const config: import('./packagers.ts').RoleSelection & { plugins: Record<string, unknown>; debugTopics?: PluginDebugConfig; inUse?: InputInUseConfig; view?: string; cameraProjection?: string; displayFallback?: string; cursor?: string; cursorScale?: number; appVersion?: string; dataFolder?: string; packageStorage?: import('./package-storage.ts').PackageStorage; frameGovernor?: false; frameGovernorMinFps?: number; frameGovernorTargetHz?: number; frameGovernorStepFps?: number; microphone?: true } = { ...startup, ...(Object.keys(debugTopics).length ? { debugTopics } : {}), ...(Object.keys(inUse).length ? { inUse } : {}), ...(o.config.debug ? { debug: portableDebugConfig(o.config.debug) } : {}), ...(o.handProfile ?? o.config.handProfile ?? o.selection.handProfile ? { handProfile: handProfile(o.handProfile ?? o.config.handProfile ?? o.selection.handProfile) } : {}), input: selection.input, ...(selection.inputs ? { inputs: selection.inputs } : {}), display: selection.display, platform: selection.platform, plugins };
  if (Buffer.byteLength(JSON.stringify(config)) > 65536) throw new Error('Oversized package configuration');
  return config;
}
