import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { build } from 'esbuild';
import { checkCorrectionModuleClosure } from './hand-correction-plugins.ts';
import { resolvePluginCatalog } from './extension-catalog.ts';
import { correctionChoice, correctionKey, liveCorrectionRegistry, runningCorrectionLayers, type CorrectionLayer } from './hand-correction-state.ts';
import { handCorrectionSettings } from './hand-correction-contract.ts';
import { correctionStackKey, type HandCorrectionDescriptor, type HandCorrectionStack } from '@app/runtime/core';
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
/** Owned immutable working artifacts, never a package/export inventory or raw source route. */
export class HandCorrectionArtifacts {
  private entries = new Map<string, { run: string; hash: string; bytes: Buffer }>();
  retire(run: string) { for (const [id, entry] of this.entries) if (entry.run === run) this.entries.delete(id); }
  read(token: string, digest: string, runs: readonly string[]): Buffer | null {
    for (const [id, entry] of this.entries) if (!runs.includes(entry.run)) this.entries.delete(id);
    const e = this.entries.get(token); return e?.hash === digest ? Buffer.from(e.bytes) : null;
  }
  /** The stack a run applies: the enabled layers in run order, or null when none is. */
  async prepare(core: string, workspace: string, rawChoice: unknown, run: string, provider: string, origin: string): Promise<HandCorrectionStack | null> {
    const layers = runningCorrectionLayers(correctionChoice(rawChoice)); if (!layers.length) return null;
    const registry = await liveCorrectionRegistry(core, workspace), prepared: HandCorrectionDescriptor[] = [];
    for (const layer of layers) prepared.push(await this.prepareLayer(core, workspace, registry, layer, run, provider, origin));
    return { version: 2, key: correctionStackKey(prepared), provider, activation: randomUUID(), layers: prepared };
  }
  private async prepareLayer(core: string, workspace: string, registry: Awaited<ReturnType<typeof liveCorrectionRegistry>>, layer: CorrectionLayer, run: string, provider: string, origin: string): Promise<HandCorrectionDescriptor> {
    const key = correctionKey(layer.key), plugin = registry.plugins.find(p => correctionKey(p) === key);
    const descriptor: HandCorrectionDescriptor = { version: 1, key, provider, activation: randomUUID(), settingsVersion: plugin?.declaration.settingsVersion ?? 1,
      settings: {}, filteringPolicy: plugin?.declaration.filteringPolicy ?? 'owns-smoothing' };
    try {
      if (!plugin?.available) throw new Error('Selected correction is missing or unavailable');
      const stored = layer.settings;
      if (stored && stored.version !== plugin.declaration.settingsVersion) throw new Error('Correction settings schema changed');
      descriptor.settings = handCorrectionSettings(plugin.declaration, stored?.values ?? {});
      if (plugin.owner === 'core') return descriptor;
      const catalog = await resolvePluginCatalog(workspace, core, true), owner = catalog.selected.find(p => p.key === plugin.owner);
      if (!owner || !plugin.closure) throw new Error('Correction owner is unavailable');
      const checked = await checkCorrectionModuleClosure(owner.sourceRoot, plugin.declaration.module, plugin.closure.sha256);
      const sources = new Map<string, Buffer>();
      for (const file of checked.files) {
        const handle = await fs.open(path.join(owner.sourceRoot, file.file), 'r');
        try {
          const stat = await handle.stat();
          if (!stat.isFile() || stat.nlink !== 1 || stat.size !== file.bytes) throw new Error('Correction changed during activation');
          const buffer = Buffer.alloc(file.bytes + 1); let size = 0;
          while (size < buffer.length) { const result = await handle.read(buffer, size, buffer.length - size, null); if (!result.bytesRead) break; size += result.bytesRead; }
          const bytes = buffer.subarray(0, size);
          if (bytes.length !== file.bytes || hash(bytes) !== file.sha256) throw new Error('Correction changed during activation');
          sources.set(file.file, bytes);
        } finally { await handle.close(); }
      }
      await checkCorrectionModuleClosure(owner.sourceRoot, checked.entry, checked.sha256);
      // Resolve only the already copied and hashed closure. The bundler never reads ambient source or packages.
      const result = await build({ entryPoints: [checked.entry], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022', logLevel: 'silent',
        plugins: [{ name: 'checked-correction', setup(b) {
          b.onResolve({ filter: /.*/ }, args => {
            const file = args.importer ? path.posix.join(path.posix.dirname(args.importer), args.path) : args.path;
            if (!sources.has(file)) throw new Error('Import outside checked correction closure');
            return { path: file, namespace: 'correction' };
          });
          b.onLoad({ filter: /.*/, namespace: 'correction' }, args => ({ contents: sources.get(args.path)!, loader: 'js' }));
        } }] });
      const bytes = Buffer.from(result.outputFiles[0].contents); if (bytes.length > 4 * 1024 * 1024) throw new Error('Correction bundle is oversized');
      const token = randomUUID(), digest = hash(bytes);
      this.entries.set(token, { run, hash: digest, bytes });
      // A run owns at most its current and newest artifact; bounded across independent live consumers too.
      const owned = [...this.entries].filter(([, e]) => e.run === run);
      for (const [id] of owned.slice(0, -2)) this.entries.delete(id);
      descriptor.hash = digest; descriptor.url = new URL(`/api/hands/correction/module/${token}/${digest}.js`, origin).href;
      return descriptor;
    } catch { descriptor.problem = 'Correction is unavailable; using raw skeleton'; return descriptor; }
  }
}
