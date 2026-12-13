// Tiny synthetic producer roots with the receipts their producers write, for retention and lease tests.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { buildInventory, embeddedStateRoot, packageStoreKey } from '../src/embedded-inputs.ts';
import { canonicalFuturePath } from '../src/plugin-artifacts.ts';
import { serviceStateRoot } from '../src/service-artifacts.ts';
import { cleanupLedgerFile } from '../src/cleanup-pending.ts';

const SHA = 'a'.repeat(64);
const name = (prefix: string) => `${prefix}-${randomBytes(4).toString('base64url').replace(/[^a-zA-Z0-9]/g, 'x').slice(0, 6).padEnd(6, 'x')}`;

export async function outputFixture(t: TestContext) {
  const base = await temporaryDirectory(t, { prefix: 'output-retention' });
  const core = canonicalFuturePath(path.join(base, 'core')), workspace = canonicalFuturePath(path.join(base, 'user')), projects = canonicalFuturePath(path.join(base, 'projects'));
  // The ledger lives in an injected sibling home, never in a candidate root and never the real home.
  const ledger = cleanupLedgerFile(path.join(base, 'home'));
  const write = async (file: string, data: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof data === 'string' ? data : JSON.stringify(data)); };
  await write(path.join(core, 'embedded/package.json'), { name: 'retention-fixture', private: true, packageManager: 'pnpm@9.15.9' });
  await write(path.join(core, 'embedded/pnpm-lock.yaml'), "lockfileVersion: '9.0'\n");
  await fs.mkdir(workspace, { recursive: true }); await fs.mkdir(projects, { recursive: true });
  const embedded = embeddedStateRoot(core, workspace), source = canonicalFuturePath(path.join(core, 'embedded'));
  // Deterministic commit order: each receipt is one second newer than the previous one.
  let clock = Date.parse('2026-01-01T00:00:00Z') / 1000;
  const stamp = async (file: string) => { clock += 1; await fs.utimes(file, clock, clock); };
  const marker = (root: string, gen: string, status: string, owner = workspace) => ({ version: 1, core, workspace: owner, cacheRoot: canonicalFuturePath(root), source, generation: gen, inputs: SHA, status });
  const storeKey = async () => packageStoreKey(await fs.readFile(path.join(core, 'embedded/pnpm-lock.yaml')), 'pnpm@9.15.9');

  /** One embedded operation: a new w generation and the root receipt, as runEmbeddedWorkspace commits them. */
  async function embeddedRun(status: 'complete' | 'failed', options: { lock?: string; service?: boolean; payload?: string } = {}) {
    const gen = name('w'), dir = path.join(embedded, gen);
    await write(path.join(dir, 'workspace/package.json'), { name: 'retention-fixture', private: true, packageManager: 'pnpm@9.15.9' });
    await write(path.join(dir, 'workspace/pnpm-lock.yaml'), options.lock ?? await fs.readFile(path.join(core, 'embedded/pnpm-lock.yaml'), 'utf8'));
    await write(path.join(dir, 'workspace/out.txt'), options.payload ?? `generated ${gen}`);
    await write(path.join(dir, '.xrb-working.json'), marker(embedded, gen, status)); await stamp(path.join(dir, '.xrb-working.json'));
    if (options.service && status === 'complete') {
      const { installedFingerprint } = await import('../src/service-artifacts.ts');
      const output = await installedFingerprint(path.join(dir, 'workspace'));
      await write(path.join(dir, '.xrb-service-runtime.json'), { version: 1, core, source, inputs: SHA, status: 'complete', runtime: 'workspace', output }); await stamp(path.join(dir, '.xrb-service-runtime.json'));
      await write(path.join(serviceStateRoot(core, workspace), 'services.json'), { version: 1, core, source, inputs: SHA, status: 'complete', runtime: `build/embedded/${path.basename(embedded)}/${gen}/workspace`, output });
    }
    await write(path.join(embedded, 'operation.json'), { version: 1, core, source, inputs: SHA, operation: 'build', status, working: gen });
    return { gen, dir };
  }
  async function store(key: string) {
    const dir = path.join(embedded, `store-${key}`);
    await write(path.join(dir, 'v3/files/aa/package'), `store ${key}`);
    return dir;
  }

  const projectRoot = (key = 'b'.repeat(24)) => path.join(workspace, 'build', 'projects', key);
  const projectScope = { core, source: path.join(core, 'embedded/projects/core/demo'), key: 'bundled:demo' };
  /** One bundled project build: a w and an r generation, the r's own receipt, then the root receipt. */
  async function projectBuild(status: 'complete' | 'failed', root = projectRoot(), html = `<html>${randomBytes(4).toString('hex')}</html>`) {
    const working = name('w'), wdir = path.join(root, working);
    await write(path.join(wdir, 'workspace/index.html'), html);
    await write(path.join(wdir, '.xrb-working.json'), marker(root, working, status)); await stamp(path.join(wdir, '.xrb-working.json'));
    if (status === 'failed') {
      await write(path.join(root, 'build.json'), { version: 1, ...projectScope, inputs: SHA, status: 'failed', working });
      return { working, generation: null as string | null };
    }
    const generation = name('r'), out = path.join(root, generation, 'out');
    await write(path.join(out, 'index.html'), html);
    const output = (await buildInventory(out)).fingerprint;
    const receipt = { version: 1, ...projectScope, inputs: SHA, status: 'complete', generation, working, output };
    await write(path.join(root, generation, 'build.json'), receipt); await stamp(path.join(root, generation, 'build.json'));
    await write(path.join(root, 'build.json'), receipt);
    return { working, generation };
  }

  /** An embedded editable project root under `<projects>/.xrb/embedded-projects`, with its current source generation. */
  async function sourceRoot(files: Record<string, string>, key = 'c'.repeat(24), version: 1 | 2 = 2) {
    const root = path.join(projects, '.xrb', 'embedded-projects', key);
    const sourceGeneration = async (content: Record<string, string>, baseline: Record<string, string> | null) => {
      const gen = name('w'), dir = path.join(root, gen);
      for (const [file, text] of Object.entries(content)) await write(path.join(dir, 'workspace/projects/core/demo', file), text);
      if (baseline) await write(path.join(dir, 'source-baseline.json'), { version: 1, relative: 'projects/core/demo', files: baseline, manifest: null });
      await write(path.join(dir, '.xrb-working.json'), marker(root, gen, 'complete', projects)); await stamp(path.join(dir, '.xrb-working.json'));
      return gen;
    };
    const working = await sourceGeneration(files, {});
    const state = (previous: string[], current = working) => ({ version, scope: { core, workspace, projects, source: path.join(core, 'embedded/projects/core/demo'), key: 'bundled:demo', relative: 'projects/core/demo' },
      baseline: SHA, outputKey: 'd'.repeat(24), legacyRunRevision: null, initialManifest: SHA, inputs: SHA, excluded: [], working: current, previous, runDefaults: { flat: false, cameraView: false } });
    await write(path.join(root, 'state.json'), state([]));
    return { root, working, sourceGeneration, setState: (previous: string[]) => write(path.join(root, 'state.json'), state(previous)) };
  }
  const list = async (root: string, pattern = /^[wrq]-|^store-/) => (await fs.readdir(root).catch(() => [] as string[])).filter(item => pattern.test(item)).sort();
  return { base, core, workspace, projects, ledger, embedded, write, embeddedRun, store, storeKey, projectRoot, projectBuild, sourceRoot, list, stamp };
}
/** Retention options that prove every older reader is gone (a reboot after adoption). */
export const afterReboot = { bootTime: Date.now() + 365 * 86_400_000 };
