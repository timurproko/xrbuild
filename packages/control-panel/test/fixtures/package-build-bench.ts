/**
 * Explicit, disposable package-build speed measurement. Not part of the test suite.
 *
 * Builds a synthetic closure with the shape of a real hand-mesh station package (many small mesh runtime files,
 * a few very large tracker payload files, a host runtime and an app), drives the real buildDelivery pipeline over it
 * and attributes every file read to the code path that opened it. Then measures single passes of the real hashing,
 * copy and scan functions, plus bench-local prototypes of the candidate speed-ups, on the same tree.
 *
 *   XRB_BENCH_ROOT=<new empty disposable folder> node packages/control-panel/test/fixtures/package-build-bench.ts
 *
 * XRB_BENCH_SCALE (default 1) scales file counts and sizes; 1 is about 22,900 files and 3.9 GB.
 * XRB_BENCH_OUT names the JSON result file (default <root>/result.json). XRB_BENCH_KEEP=1 keeps the data.
 * XRB_BENCH_MICRO=0 stops after the pipeline run(s). XRB_BENCH_CLEAN=1 adds a second, untraced pipeline run. XRB_BENCH_POOL (default 4) is the largest worker count of the parallel prototypes.
 * The run is single-threaded except for the bounded parallel prototypes; peak disk use is about 5x the closure.
 */
import fsCb from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomFillSync } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import type { HostedArtifactAdapter } from '../../src/hosted-artifact.ts';
import type { TargetBuildOptions } from '../../src/packagers.ts';
import { peFixture } from '../pe.fixture.ts';

const ROOT = process.env.XRB_BENCH_ROOT;
if (!ROOT) throw new Error('Set XRB_BENCH_ROOT to a new, empty, disposable folder');
const SCALE = Number(process.env.XRB_BENCH_SCALE ?? '1');
const POOL = Math.max(2, Number(process.env.XRB_BENCH_POOL ?? '4'));
const OUT = process.env.XRB_BENCH_OUT ?? path.join(ROOT, 'result.json');
if (!(SCALE > 0 && SCALE <= 1)) throw new Error('XRB_BENCH_SCALE must be in (0, 1]');
await fs.mkdir(ROOT, { recursive: true });
if ((await fs.readdir(ROOT)).length) throw new Error('XRB_BENCH_ROOT must be empty');

// ---------------------------------------------------------------------------------------------------------------
// Instrumentation: count bytes, opens and open-to-close time per calling code path and per pipeline phase.
// ---------------------------------------------------------------------------------------------------------------
interface Cell { opens: number; bytes: number; ms: number }
let phase = 'setup', tracing = false;
const cells = new Map<string, Cell>(), meta = new Map<string, { lstat: number; stat: number; readdir: number; written: number }>();
const metaOf = () => { let m = meta.get(phase); if (!m) meta.set(phase, m = { lstat: 0, stat: 0, readdir: 0, written: 0 }); return m; };
const SRC = /[\\/]control-panel[\\/]src[\\/]([\w-]+)\.ts:\d+/;
Error.stackTraceLimit = 60;
function caller(): string {
  const names: string[] = [];
  for (const line of new Error().stack!.split('\n').slice(3)) {
    const file = SRC.exec(line); if (!file) continue;
    const name = /at (?:async )?([\w$.<>]+) \(/.exec(line)?.[1] ?? '<anon>';
    const label = `${file[1]}:${name.replace(/^Object\./, '')}`;
    if (names.at(-1) !== label) names.push(label);
    if (names.length >= 6) break;
  }
  return names.join(' < ') || '<outside src>';
}
const cellOf = (key: string) => { const k = `${phase} | ${key}`; let c = cells.get(k); if (!c) cells.set(k, c = { opens: 0, bytes: 0, ms: 0 }); return c; };
const tracked = new WeakMap<object, { cell: Cell; start: number }>();
const original = { open: fs.open, readFile: fs.readFile, copyFile: fs.copyFile, writeFile: fs.writeFile, lstat: fs.lstat, stat: fs.stat, readdir: fs.readdir, createReadStream: fsCb.createReadStream, createWriteStream: fsCb.createWriteStream };
{
  const probe = await original.open(process.execPath, 'r');
  const proto = Object.getPrototypeOf(probe); await probe.close();
  const read = proto.read;
  proto.read = async function (this: object, ...args: unknown[]) {
    const result = await read.apply(this, args); const t = tracked.get(this); if (t) t.cell.bytes += result.bytesRead; return result;
  };
  (fs as any).open = async (...args: Parameters<typeof fs.open>) => {
    const handle = await original.open(...args);
    if (tracing && !/[wa+]/.test(String(args[1] ?? 'r'))) {
      const cell = cellOf(caller()), start = performance.now(), close = handle.close;
      cell.opens++; tracked.set(handle, { cell, start });
      // FileHandle.close is an own property of each handle, not a prototype method.
      handle.close = function (this: typeof handle) { if (tracked.delete(handle)) cell.ms += performance.now() - start; return close.call(this); };
    }
    return handle;
  };
  (fs as any).readFile = async (...args: Parameters<typeof fs.readFile>) => {
    const start = performance.now(), result = await (original.readFile as any)(...args);
    if (tracing && typeof args[0] === 'string') { const cell = cellOf(caller()); cell.opens++; cell.bytes += Buffer.byteLength(result); cell.ms += performance.now() - start; }
    return result;
  };
  (fs as any).copyFile = async (...args: Parameters<typeof fs.copyFile>) => {
    const start = performance.now(); await original.copyFile(...args);
    if (tracing) { const cell = cellOf(`${caller()} [kernel copy]`), size = (await original.stat(args[0])).size; cell.opens++; cell.bytes += size; cell.ms += performance.now() - start; metaOf().written += size; }
  };
  (fs as any).writeFile = async (...args: Parameters<typeof fs.writeFile>) => {
    if (tracing && (typeof args[1] === 'string' || Buffer.isBuffer(args[1]))) metaOf().written += Buffer.byteLength(args[1] as string);
    return (original.writeFile as any)(...args);
  };
  (fs as any).lstat = (...args: any[]) => { if (tracing) metaOf().lstat++; return (original.lstat as any)(...args); };
  (fs as any).stat = (...args: any[]) => { if (tracing) metaOf().stat++; return (original.stat as any)(...args); };
  (fs as any).readdir = (...args: any[]) => { if (tracing) metaOf().readdir++; return (original.readdir as any)(...args); };
  (fsCb as any).createReadStream = (...args: any[]) => {
    const stream = (original.createReadStream as any)(...args);
    if (tracing && typeof args[0] === 'string') {
      const cell = cellOf(`${caller()} [stream copy]`), start = performance.now(); cell.opens++;
      stream.on('data', (chunk: Buffer) => { cell.bytes += chunk.length; });
      stream.on('close', () => { cell.ms += performance.now() - start; });
    }
    return stream;
  };
  (fsCb as any).createWriteStream = (...args: any[]) => {
    const stream = (original.createWriteStream as any)(...args);
    if (tracing) { const m = metaOf(); const write = stream.write; stream.write = function (chunk: Buffer, ...rest: any[]) { m.written += chunk.length; return write.call(this, chunk, ...rest); }; }
    return stream;
  };
  syncBuiltinESMExports();
}
// Modules under measurement are imported only after the filesystem is instrumented.
const { buildDelivery } = await import('../../src/build-pipeline.ts');
const { digest, copyContent, verifyContent, stagedContentFingerprint, plainPath } = await import('../../src/package-content.ts');
const { meshSourceFingerprint, meshRuntimeReceipt, resolveMeshRuntime, MESH_RUNTIME_RECEIPT } = await import('../../src/hand-mesh-runtime.ts');
const { readPluginPayload } = await import('../../src/plugin-payload.ts');
const { scanDeliveryFile } = await import('../../src/delivery-scan.ts');
const { deliveryFindings } = await import('../../src/delivery-gates.ts');
const { handMeshDeclaration } = await import('../../src/hand-mesh-contract.ts');
const { handProfile } = await import('../../../runtime/src/hand-profile.ts');

// ---------------------------------------------------------------------------------------------------------------
// Synthetic closure. Bytes are random with the high bit set: no printable runs, so content scans find nothing,
// as in a clean real build, while every byte is still read and hashed.
// ---------------------------------------------------------------------------------------------------------------
const MB = 1024 * 1024;
const noise = Buffer.alloc(64 * MB); randomFillSync(noise); for (let i = 0; i < noise.length; i++) noise[i] |= 0x80;
let generated = { files: 0, bytes: 0 };
async function blob(file: string, size: number, seed: number) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const handle = await original.open(file, 'wx');
  try {
    let written = 0, offset = (seed * 7919 * 4096) % (noise.length - 1);
    const unique = Buffer.alloc(8); unique.writeBigUInt64LE(BigInt(seed) | 0x8080808080808080n);
    if (size >= 8) { await handle.write(unique); written = 8; }
    while (written < size) {
      const length = Math.min(size - written, noise.length - offset);
      await handle.write(noise, offset, length); written += length; offset = 0;
    }
  } finally { await handle.close(); }
  generated.files++; generated.bytes += size;
}
const write = async (name: string, value: unknown) => {
  const file = path.join(ROOT, name); await fs.mkdir(path.dirname(file), { recursive: true });
  await original.writeFile(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); return file;
};
const n = (count: number) => Math.max(1, Math.round(count * SCALE));
const size = (bytes: number) => Math.max(64, Math.round(bytes * SCALE));
const shape = {
  meshSmall: { files: n(22_580), bytes: size(330 * MB) }, meshLarge: { files: n(25), bytes: size(900 * MB) },
  trackerLarge: { files: n(4), each: size(450 * MB) }, trackerSmall: { files: n(38), each: size(13.4 * MB) },
  host: { cef: size(220 * MB), locales: n(52), locale: size(512 * 1024), other: size(24 * MB) },
  app: { files: n(200), bytes: size(48 * MB) }, meshSource: { files: n(300), bytes: size(16 * MB) },
};
console.log(`[bench] generating synthetic closure in ${ROOT} (scale ${SCALE})`);
let started = performance.now();
let seed = 1;
// App.
await write('app/index.html', '<html><body>Synthetic package benchmark</body></html>');
for (let i = 0; i < shape.app.files; i++) await blob(path.join(ROOT, `app/assets/group${i % 10}/asset${i}.${['js', 'png', 'bin', 'glb'][i % 4]}`), Math.round(shape.app.bytes / shape.app.files), seed++);
// Host runtime.
await blob(path.join(ROOT, 'host/app-host.exe'), size(3 * MB), seed++); await blob(path.join(ROOT, 'host/mesh-supervisor.exe'), size(1 * MB), seed++);
await blob(path.join(ROOT, 'host/libcef.dll'), shape.host.cef, seed++);
for (const name of ['resources.pak', 'icudtl.dat', 'v8_context_snapshot.bin', 'chrome_elf.dll', 'libEGL.dll', 'libGLESv2.dll', 'd3dcompiler_47.dll', 'vk_swiftshader.dll']) await blob(path.join(ROOT, 'host', name), Math.round(shape.host.other / 8), seed++);
for (let i = 0; i < shape.host.locales; i++) await blob(path.join(ROOT, `host/locales/l${i}.pak`), shape.host.locale, seed++);
// Tracker provider: one DLL, one notice, the rest large model files.
await write('bin/tracker/tracker.dll', peFixture()); await write('bin/tracker/LICENSE.txt', 'TERMS');
for (let i = 0; i < shape.trackerLarge.files; i++) await blob(path.join(ROOT, `bin/tracker/model${i}.bin`), shape.trackerLarge.each, seed++);
for (let i = 0; i < shape.trackerSmall.files; i++) await blob(path.join(ROOT, `bin/tracker/table${i}.bin`), shape.trackerSmall.each, seed++);
await write('provider/xrb-delivery.json', { version: 1, nodes: [
  { id: 'terms', label: 'Provider terms', kind: 'notice', payload: 'terms.json', redistributable: true },
  { id: 'library', label: 'library', kind: 'payload', payload: 'library.json', notices: ['terms'], redistributable: true },
  { id: 'models', label: 'models', kind: 'payload', payload: 'models.json', notices: ['terms'], redistributable: true },
] });
await write('provider/terms.json', { version: 2, files: [{ from: 'bin', include: ['LICENSE.txt'], redistributable: true }] });
await write('provider/library.json', { version: 2, files: [{ from: 'bin', include: ['tracker.dll'], redistributable: true }] });
await write('provider/models.json', { version: 2, files: [{ from: 'bin', include: ['*.bin'], redistributable: true }] });
// Mesh plugin source (fingerprinted, never shipped except its notice) and its prepared CPU runtime generation.
await write('surface/terms/LICENSE.txt', 'MESH TERMS');
await write('surface/terms.json', { version: 2, files: [{ from: 'terms', include: ['LICENSE.txt'], redistributable: true }] });
const meshPayload = { version: 2, files: [{ from: 'runtime', include: ['**/*'], redistributable: true }] };
await write('surface/xrb-mesh-payload.json', meshPayload); await write('surface/runtime.json', meshPayload);
await write('surface/xrb-delivery.json', { version: 1, nodes: [
  { id: 'terms', label: 'Mesh terms', kind: 'notice', payload: 'terms.json', redistributable: true },
  { id: 'cpu', label: 'CPU runtime', kind: 'runtime', payload: 'runtime.json', runtime: { id: 'surface', generation: 'cpu1', program: 'worker.exe' }, requires: ['workspace:tracker/models'], notices: ['terms'], redistributable: true },
] });
for (let i = 0; i < shape.meshSource.files; i++) await blob(path.join(ROOT, `surface/python/module${i % 12}/part${i}.py`), Math.round(shape.meshSource.bytes / shape.meshSource.files), seed++);
const generation = path.join(ROOT, 'user/plugins/surface/cpu1');
await blob(path.join(generation, 'worker.exe'), size(2 * MB), seed++);
for (let i = 0; i < shape.meshLarge.files; i++) await blob(path.join(generation, `python/Lib/site-packages/engine/core${i}.pyd`), Math.round(shape.meshLarge.bytes / shape.meshLarge.files), seed++);
for (let i = 0; i < shape.meshSmall.files; i++) {
  const bytes = Math.max(64, Math.round((shape.meshSmall.bytes / shape.meshSmall.files) * (0.1 + 1.8 * ((i * 2654435761) % 1000) / 1000)));
  await blob(path.join(generation, `python/Lib/site-packages/pkg${i % 400}/sub${(i >> 4) % 6}/mod${i}.${['py', 'pyc', 'pyd', 'json'][i % 4]}`), bytes, seed++);
}
const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'cpu1' }, capabilities: [], packagePolicy: { version: 1 }, settingsVersion: 1 });
const owner = { key: 'workspace:surface', sourceRoot: path.join(ROOT, 'surface'), dependencyRoot: path.join(ROOT, 'deps'), meta: { handMesh: declaration } };
await write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await meshRuntimeReceipt({ owner: owner.key, sourceRoot: owner.sourceRoot, declaration }, generation));
const setupSeconds = (performance.now() - started) / 1000;
console.log(`[bench] generated ${generated.files} files, ${(generated.bytes / 1e9).toFixed(2)} GB in ${setupSeconds.toFixed(0)} s`);

// ---------------------------------------------------------------------------------------------------------------
// Stand-in station target: a store-only archive (index at the end) with a streaming inspect adapter.
// The real Station packager also compresses; its own writing time is reported separately and not optimized here.
// ---------------------------------------------------------------------------------------------------------------
const archive: HostedArtifactAdapter = {
  plan(input) { return { version: 1, paths: Object.fromEntries(Object.keys(input.built.files).map(name => [name, name])) }; },
  async inspect(file, visit, signal) {
    const handle = await fs.open(file, 'r');
    try {
      const total = (await handle.stat()).size, tail = Buffer.alloc(8);
      await handle.read(tail, 0, 8, total - 8);
      const length = Number(tail.readBigUInt64LE()), index = Buffer.alloc(length);
      await handle.read(index, 0, length, total - 8 - length);
      const buffer = Buffer.alloc(MB);
      for (const [name, offset, bytes] of JSON.parse(index.toString('utf8')) as [string, number, number][]) {
        signal?.throwIfAborted();
        await visit(name, (async function* () {
          for (let position = offset, left = bytes; left > 0;) {
            const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, left), position);
            if (!bytesRead) throw new Error('Truncated bench archive');
            position += bytesRead; left -= bytesRead; yield buffer.subarray(0, bytesRead);
          }
        })());
      }
    } finally { await handle.close(); }
  },
};
let packagerMs = 0;
async function writeArchive(input: TargetBuildOptions) {
  const t = performance.now(), file = path.join(input.out, 'bench.pkg'), output = await fs.open(file, 'wx');
  try {
    const index: [string, number, number][] = []; let offset = 0;
    for (const name of Object.keys(input.built.files)) {
      const source = await fs.open(path.join(input.built.root, name), 'r'); let bytes = 0;
      try { for await (const chunk of source.createReadStream({ autoClose: false, highWaterMark: MB })) { await output.write(chunk); bytes += chunk.length; } } finally { await source.close(); }
      index.push([name, offset, bytes]); offset += bytes;
    }
    const json = Buffer.from(JSON.stringify(index)), tail = Buffer.alloc(8); tail.writeBigUInt64LE(BigInt(json.length));
    await output.write(json); await output.write(tail);
  } finally { await output.close(); }
  packagerMs += performance.now() - t;
  return { file };
}

// ---------------------------------------------------------------------------------------------------------------
// Pipeline runs.
// ---------------------------------------------------------------------------------------------------------------
const selection = { input: 'tracker', inputs: ['tracker'], display: 'desktop', platform: '', handProfile: handProfile({ sizeFactor: 1.1 }) };
function options(lines: string[], run: string) {
  return { publication: { publisher: 'web', id: 'surface' }, mesh: { catalog: { selected: [owner] } as any, userRoot: path.join(ROOT!, 'user'), choice: { version: 1, selected: { owner: owner.key, id: 'surface' }, settings: {} } },
    app: path.join(ROOT!, 'app'), runtimeDir: path.join(ROOT!, 'host'), pluginDirs: { tracker: path.join(ROOT!, 'bin/tracker') },
    pluginPayloads: { tracker: { owner: 'workspace:tracker', sourceRoot: path.join(ROOT!, 'provider'), dependencyRoot: path.join(ROOT!, 'deps') } }, plugins: ['tracker'], selection,
    handPolicy: 'native' as const, handSelection: { presetId: 'p-bench', revision: 'a'.repeat(64) }, config: { ...selection, plugins: { tracker: { profile: 'current' } } },
    projectName: 'Bench', identity: { version: '1.0.0' }, out: path.join(ROOT!, `${run}-out`), workDir: path.join(ROOT!, `${run}-work`), signal: new AbortController().signal,
    log: (line: string) => {
      lines.push(line);
      const step = /^pipeline: (\w+)/.exec(line)?.[1]; if (step) phase = step;
      if (/^(?:pipeline|measurement|closure):|^check |\w+: [\w ]+ done: /.test(line)) console.log(`[bench:${run}] ${line}`);
    } };
}
async function pipeline(run: string, trace: boolean) {
  const lines: string[] = []; tracing = trace; phase = 'resolve'; packagerMs = 0;
  const t = performance.now();
  const result = await buildDelivery({ name: 'bench-station', artifact: archive, needs: { built: true }, build: writeArchive }, options(lines, run) as any, path.join(ROOT!, `${run}-stage`));
  const total = performance.now() - t; tracing = false;
  const phases = Object.fromEntries(lines.flatMap(line => { const m = /^measurement: (\w+) completed in (\d+) ms/.exec(line); return m ? [[m[1], Number(m[2]) / 1000]] : []; }));
  const closure = /closure: (\d+) payload files, (\d+) measured bytes/.exec(lines.find(line => line.startsWith('closure:')) ?? '');
  // Free the disk before the next run; the micro passes use the source tree and one staged copy.
  const passes = lines.filter(line => /^check |\w+: [\w ]+ done: /.test(line));
  return { run, totalSeconds: total / 1000, phases, passes, packagerSeconds: packagerMs / 1000, closure: { files: Number(closure?.[1]), bytes: Number(closure?.[2]) }, artifactBytes: result.sizeBytes };
}
const runs: Awaited<ReturnType<typeof pipeline>>[] = [];
runs.push(await pipeline('traced', true));
const traced = [...cells.entries()].map(([key, cell]) => ({ key, ...cell, seconds: cell.ms / 1000 })).sort((a, b) => b.bytes - a.bytes);
const counters = Object.fromEntries(meta);
await fs.rm(path.join(ROOT, 'traced-out'), { recursive: true, force: true });
// An optional second, untraced run shows the instrumentation overhead (negligible at 2% scale: 19.6 s vs 19.1 s).
if (process.env.XRB_BENCH_CLEAN === '1') {
  runs.push(await pipeline('clean', false));
  await fs.rm(path.join(ROOT, 'clean-out'), { recursive: true, force: true });
  await fs.rm(path.join(ROOT, 'clean-stage'), { recursive: true, force: true });
}

if (process.env.XRB_BENCH_MICRO === '0') {
  await finish({ micro: [] });
  process.exit(0);
}
// ---------------------------------------------------------------------------------------------------------------
// Single passes of the real functions, and prototypes of the candidates, on the same (warm) tree.
// ---------------------------------------------------------------------------------------------------------------
const closureBytes = runs[0].closure.bytes;
const staged = path.join(ROOT, 'traced-stage');
const files = async (root: string): Promise<string[]> => (await fs.readdir(root, { recursive: true, withFileTypes: true })).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name)).sort();
const meshFiles = (await files(path.join(staged, 'runtime/hand-mesh'))).filter(f => !f.endsWith('mesh.json'));
const trackerFiles = await files(path.join(staged, 'plugins/tracker'));
const allStaged = await files(staged);
const sum = async (list: string[]) => { let b = 0; for (const f of list) b += (await original.stat(f)).size; return b; };
const sets = { mesh: { list: meshFiles, bytes: await sum(meshFiles) }, tracker: { list: trackerFiles, bytes: await sum(trackerFiles) }, all: { list: allStaged, bytes: await sum(allStaged) } };
const micro: { step: string; set: string; files: number; bytes: number; seconds: number; note?: string }[] = [];
async function time(step: string, set: keyof typeof sets | string, count: { files: number; bytes: number }, work: () => Promise<unknown>, note?: string) {
  const t = performance.now(); await work(); const seconds = (performance.now() - t) / 1000;
  micro.push({ step, set, files: count.files, bytes: count.bytes, seconds, ...(note ? { note } : {}) });
  console.log(`[bench:micro] ${step} (${set}): ${seconds.toFixed(2)} s, ${count.files} files, ${(count.bytes / 1e9).toFixed(2)} GB`);
}
async function pool<T>(items: string[], width: number, work: (item: string) => Promise<T>): Promise<T[]> {
  const results = new Array<T>(items.length); let next = 0;
  await Promise.all(Array.from({ length: width }, async () => { while (next < items.length) { const i = next++; results[i] = await work(items[i]); } }));
  return results;
}
// Raw costs.
{
  const buffer = noise.subarray(0, 64 * MB);
  await time('raw SHA-256 of memory (no I/O)', 'memory', { files: 0, bytes: 16 * buffer.length }, async () => { const h = createHash('sha256'); for (let i = 0; i < 16; i++) h.update(buffer); h.digest(); });
}
for (const [name, set] of Object.entries(sets)) {
  if (name === 'all') continue;
  await time('read only, no hash (64 KiB stream)', name, { files: set.list.length, bytes: set.bytes }, async () => { for (const f of set.list) { const h = await original.open(f, 'r'); try { for await (const _ of h.createReadStream({ autoClose: false })) { /* read */ } } finally { await h.close(); } } });
  await time('stat only (size, mtime, file id)', name, { files: set.list.length, bytes: 0 }, async () => { for (const f of set.list) await original.stat(f, { bigint: true }); });
  await time('plainPath only (lstat of every ancestor)', name, { files: set.list.length, bytes: 0 }, async () => { for (const f of set.list) await plainPath(f); });
  await time('digest() sequential (current)', name, { files: set.list.length, bytes: set.bytes }, async () => { for (const f of set.list) await digest(f); });
  for (let width = 2; width <= POOL; width *= 2) await time(`digest() pool ${width} (candidate c)`, name, { files: set.list.length, bytes: set.bytes }, () => pool(set.list, width, f => digest(f)));
  await time('scanDeliveryFile() sequential (current)', name, { files: set.list.length, bytes: set.bytes }, async () => { for (const f of set.list) await scanDeliveryFile(f, path.relative(staged, f).replaceAll('\\', '/')); });
  await time(`scanDeliveryFile() pool ${POOL} (candidate c)`, name, { files: set.list.length, bytes: set.bytes }, () => pool(set.list, POOL, f => scanDeliveryFile(f, path.relative(staged, f).replaceAll('\\', '/'))));
}
// Mesh source fingerprint and receipt verification, as resolve and stage call them.
{
  const sourceFiles = await files(owner.sourceRoot);
  await time('meshSourceFingerprint()', 'mesh source', { files: sourceFiles.length, bytes: await sum(sourceFiles) }, () => meshSourceFingerprint(owner.sourceRoot));
  const genFiles = (await files(generation)).filter(f => !f.endsWith(MESH_RUNTIME_RECEIPT));
  const genBytes = await sum(genFiles);
  await time('resolveMeshRuntime({verify}) (3 source fingerprints + runtime inventory)', 'mesh runtime', { files: genFiles.length, bytes: genBytes }, () => resolveMeshRuntime({ owner: owner.key, sourceRoot: owner.sourceRoot, declaration }, { verify: true, userRoot: path.join(ROOT!, 'user') }));
  const launch = await resolveMeshRuntime({ owner: owner.key, sourceRoot: owner.sourceRoot, declaration }, { verify: true, userRoot: path.join(ROOT!, 'user') });
  const notice = path.join(owner.sourceRoot, 'terms/LICENSE.txt'), terms = { root: path.dirname(notice), files: [{ relative: 'LICENSE.txt', source: notice, hash: await digest(notice) }] };
  let plan: Awaited<ReturnType<typeof readPluginPayload>> | undefined;
  await time('readPluginPayload() (glob + digest each file)', 'mesh runtime', { files: genFiles.length, bytes: genBytes }, async () => { plan = await readPluginPayload(launch.cwd, meshPayload, { sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot }, launch.cwd, { verifiedRuntime: launch.verification, notices: [terms] }); });
  await time('verifyContent() (one source digest per file)', 'mesh runtime', { files: genFiles.length, bytes: genBytes }, () => verifyContent(plan!));
  const copyTarget = path.join(ROOT, 'copy-current');
  await time('copyContent() with signal (digest src, stream copy, digest dst, digest src)', 'mesh runtime', { files: genFiles.length, bytes: genBytes }, () => copyContent(plan!, copyTarget, new AbortController().signal));
  await fs.rm(copyTarget, { recursive: true, force: true });
  const kernelTarget = path.join(ROOT, 'copy-kernel');
  await time('copyContent() without signal (digest src, CopyFile, digest dst, digest src)', 'mesh runtime', { files: genFiles.length, bytes: genBytes }, () => copyContent(plan!, kernelTarget));
  await fs.rm(kernelTarget, { recursive: true, force: true });
  // Candidate (a): one source read that hashes and writes, one target digest, a post-copy source stat check.
  const hashCopy = async (source: string, target: string, expected: string) => {
    await plainPath(target, true); await fs.mkdir(path.dirname(target), { recursive: true });
    const input = await original.open(source, 'r'), output = await original.open(target, 'wx'), hash = createHash('sha256');
    try {
      const before = await input.stat();
      if (!before.isFile() || before.nlink !== 1) throw new Error('not regular');
      const buffer = Buffer.alloc(256 * 1024);
      for (;;) { const { bytesRead } = await input.read(buffer, 0, buffer.length, null); if (!bytesRead) break; hash.update(buffer.subarray(0, bytesRead)); await output.write(buffer, 0, bytesRead); }
      const after = await input.stat();
      if (after.size !== before.size || after.mtimeMs !== before.mtimeMs || hash.digest('hex') !== expected) throw new Error('changed');
    } finally { await input.close(); await output.close(); }
    if (await digest(target) !== expected) throw new Error('target differs');
  };
  const protoTarget = path.join(ROOT, 'copy-candidate-a');
  await time('candidate a: hash while copying + target digest (sequential)', 'mesh runtime', { files: genFiles.length, bytes: genBytes }, async () => { for (const f of plan!.files) await hashCopy(f.source!, path.join(protoTarget, f.relative), f.hash); });
  await fs.rm(protoTarget, { recursive: true, force: true });
  await time(`candidate a+c: hash while copying + target digest, pool ${POOL}`, 'mesh runtime', { files: genFiles.length, bytes: genBytes }, () => pool(plan!.files.map((_, i) => String(i)), POOL, i => { const f = plan!.files[Number(i)]; return hashCopy(f.source!, path.join(protoTarget, f.relative), f.hash); }));
  await fs.rm(protoTarget, { recursive: true, force: true });
  // Candidate (b): a stat comparison instead of a re-hash, for every file of the mesh runtime plan.
  const stamps = new Map<string, string>();
  for (const f of plan!.files) { const s = await original.stat(f.source!, { bigint: true }); stamps.set(f.source!, `${s.size}:${s.mtimeNs}:${s.ctimeNs}:${s.ino}:${s.dev}`); }
  await time('candidate b: stat comparison instead of re-hash', 'mesh runtime', { files: genFiles.length, bytes: 0 }, async () => { for (const f of plan!.files) { await plainPath(f.source!); const s = await original.stat(f.source!, { bigint: true }); if (stamps.get(f.source!) !== `${s.size}:${s.mtimeNs}:${s.ctimeNs}:${s.ino}:${s.dev}`) throw new Error('changed'); } });
}
// Verify-phase passes over the whole staged tree.
{
  await time('stagedContentFingerprint() (walk + digest every staged file)', 'all', { files: sets.all.list.length, bytes: sets.all.bytes }, () => stagedContentFingerprint(staged));
  const declared: Record<string, string> = {};
  for (const f of allStaged) declared[path.relative(staged, f).replaceAll('\\', '/')] = await digest(f);
  await time('deliveryFindings() without reviews (digest + scan per file)', 'all', { files: sets.all.list.length, bytes: sets.all.bytes }, () => deliveryFindings(staged, declared, 'package'));
}

await finish({ micro });

async function finish(extra: { micro: unknown[] }) {
  const result = { started: new Date().toISOString(), machine: { cpus: os.cpus().length, cpu: os.cpus()[0]?.model, memoryGB: Math.round(os.totalmem() / 1e9), node: process.version, platform: `${os.platform()} ${os.release()}` },
    scale: SCALE, shape, generated, setupSeconds, closureBytes: runs[0].closure.bytes, runs, traced, counters, ...extra };
  await fs.writeFile(OUT, JSON.stringify(result, null, 2));
  console.log(`[bench] wrote ${OUT}`);
  if (process.env.XRB_BENCH_KEEP !== '1') {
    for (const entry of await fs.readdir(ROOT!)) if (path.join(ROOT!, entry) !== path.resolve(OUT)) await fs.rm(path.join(ROOT!, entry), { recursive: true, force: true });
    console.log('[bench] removed the synthetic data');
  }
}
