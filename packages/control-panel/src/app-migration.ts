// Explicit, conservative source migration. Browsing/discovery never calls this module's writer.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { neutralAppSource, legacyRuntimePackages as packages, remainingRuntimeReferences, runtimeViteAlias } from './app-migration-source.ts';
export { neutralAppSource } from './app-migration-source.ts';
import { assertAppRuntime, copyAppRuntime } from './app-runtime.ts';
import { projectFile } from './embedded-projects.ts';
import { assertEditableProject } from './project-access.ts';
import { LEGACY_MANIFEST, MANIFEST, projectManifest, type Project } from './projects.ts';
import type { JobContext } from './jobs.ts';

export async function needsAppMigration(p: Project): Promise<boolean> {
  if (projectManifest(p) === LEGACY_MANIFEST) return true;
  for (const name of ['vite.config.js', 'vite.config.ts', 'vite.config.mjs', 'vite.config.mts']) {
    const file = await projectFile(p, name).catch(() => null);
    if (!file || (await fs.stat(file)).size > 65536) continue;
    if (/XRB_CORE|@xr-build\//.test(await fs.readFile(file, 'utf8'))) return true;
  }
  return false;
}

export function neutralViteConfig(text: string, fileName = 'vite.config.js'): string {
  // Only documented source-alias configurations are handled. Unknown forms fail before any write.
  const knownCore = /^const core = process\.env\.XRB_CORE;\r?\n/m.test(text) && !!runtimeViteAlias(text, fileName) && /@xr-build\/(?:sdk|react|ui-kit)/.test(text);
  const removed: string[] = [];
  if (knownCore) {
    removed.push('core');
    text = text.replace(/^const core = process\.env\.XRB_CORE;\r?\n/m, '')
      .replace(/^if \(!core\) throw new Error\([^\n]*\);\r?\n/m, '')
      .replace(/^const (sdk|source) = \(pkg\) => path\.join\(core,\s*['"]packages['"],\s*pkg,\s*['"]src['"],\s*['"]index\.ts['"]\);\r?\n/gm, (_line, name: string) => { removed.push(name); return ''; });
  }
  const alias = runtimeViteAlias(text, fileName);
  if (alias && /@xr-build\/(?:sdk|react|ui-kit)/.test(text)) {
    if (!knownCore) throw new Error(`${fileName}:1: Unknown runtime alias ownership; migrate this configuration explicitly`);
    const object = text.slice(alias.start, alias.end);
    const entries = /['"]@xr-build\/(?:sdk|react|ui-kit(?:\/react|\/theme-choices)?)['"]\s*:\s*(?:(?:sdk|source)\(['"](?:sdk|react|ui-kit)['"]\)|path\.join\(core,\s*['"]packages\/(?:sdk|react|ui-kit)\/src\/(?:index\.ts|react\/index\.ts|theme-choices\.ts)['"]\))/g;
    const body = object.slice(1, -1).replace(/\/\/[^\n]*/g, '');
    if (!entries.test(body) || body.replace(entries, '').replace(/[\s,]/g, '')) throw new Error('Custom Vite aliases require an explicit config migration');
    text = text.slice(0, alias.start) + '{}' + text.slice(alias.end);
  }
  if (knownCore) text = text.replace(/\[searchForWorkspaceRoot\(process\.cwd\(\)\),\s*core\]/g, '[searchForWorkspaceRoot(process.cwd())]');
  if (/(?:from\s*|import\s*\()['"]@xr-build\//.test(text)) throw new Error('Runtime imports in Vite config require explicit migration');
  text = neutralAppSource(text, fileName);
  const unresolved = remainingRuntimeReferences(text, fileName, removed);
  if (unresolved.length) throw new Error(`Unsupported core-dependent Vite config; no files were changed:\n${unresolved.join('\n')}`);
  return text;
}
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
export async function migrateApp(core: string, workspace: string, p: Project, ctx: Pick<JobContext, 'line'>): Promise<void> {
  assertEditableProject(core, workspace, p);
  if (!p.manifest || p.origin === 'bundled' || p.workingRoot) throw new Error('Only independent workspace apps can be migrated');
  const lock = path.join(p.dir, '.runtime-migration.lock'), handle = await fs.open(lock, 'wx');
  try {
    const edits: Array<{ file: string; before: string; after: string }> = [];
    const inspected: Array<{ file: string; before: string; after: string }> = [];
    const problems: string[] = [];
    const manifest = projectManifest(p);
    if (manifest === LEGACY_MANIFEST && await fs.lstat(path.join(p.dir, MANIFEST)).then(() => true, () => false)) throw new Error('app.json already exists; reload the selected project before retrying (both manifests were left unchanged)');
    const omitted = new Set(['node_modules', '.git']);
    const generated = new Set(['dist', 'build', 'builds']);
    const visit = async (relative = '') => {
      for (const name of await fs.readdir(path.join(p.dir, relative))) {
        if (omitted.has(name) || !relative && ['runtime', '.runtime-migration.lock'].includes(name)) continue;
        const next = relative ? `${relative}/${name}` : name, file = path.join(p.dir, next), stat = await fs.lstat(file);
        if (stat.isSymbolicLink() || stat.isFile() && stat.nlink !== 1) throw new Error(`Migration refuses linked source: ${next}`);
        if (stat.isDirectory()) { await visit(next); continue; }
        if (!stat.isFile()) continue;
        if (stat.size > 2 * 1024 * 1024) throw new Error(`${next}:1: file too large to inspect safely; migrate explicitly`);
        const before = await fs.readFile(await projectFile(p, next), 'utf8');
        let after = before;
        try {
          after = generated.has(next.split('/')[0]) ? before : /^vite\.config\./.test(name) ? neutralViteConfig(before, next)
            : /\.(?:[cm]?js|jsx|ts|tsx)$/.test(name) ? neutralAppSource(before, next) : before;
        } catch (error) { problems.push(`${next}:1: ${(error as Error).message}`); }
        if (next === 'package.json') {
          const pkg = JSON.parse(after);
          for (const group of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) if (pkg[group]) for (const name of Object.keys(pkg[group])) if (packages.has(name) || ['@app/runtime', '@app/runtime/react', '@app/runtime/ui'].includes(name)) delete pkg[group][name];
          (pkg.dependencies ??= {})['@app/runtime'] = 'file:./runtime';
          after = JSON.stringify(pkg, null, 2) + '\n';
        }
        problems.push(...remainingRuntimeReferences(after, next));
        inspected.push({ file: next, before, after });
        if (before !== after) edits.push({ file: next, before, after });
      }
    };
    await visit();
    if (problems.length) throw new Error(`Migration refused before writes; author changes required:\n${problems.join('\n')}`);
    const packageEdit = edits.find(edit => edit.file === 'package.json');
    const packageText = packageEdit?.after ?? await fs.readFile(await projectFile(p, 'package.json'), 'utf8');
    const hasRuntime = await fs.lstat(path.join(p.dir, 'runtime')).then(() => true, () => false);
    if (packageEdit && hasRuntime) throw new Error('runtime/ already exists; preserve or relocate it before migration');
    if (hasRuntime) await assertAppRuntime(core, path.join(p.dir, 'runtime'));
    const needsRuntime = JSON.parse(packageText).dependencies?.['@app/runtime'] === 'file:./runtime' && !hasRuntime;
    const legacy = manifest === LEGACY_MANIFEST ? await fs.readFile(await projectFile(p, manifest), 'utf8') : null;
    ctx.line('Migration diff (before any app source is written):');
    for (const edit of edits) {
      ctx.line(`--- ${edit.file}\n+++ ${edit.file}\n${edit.before.split('\n').map(line => `-${line}`).join('\n')}\n${edit.after.split('\n').map(line => `+${line}`).join('\n')}`);
    }
    if (legacy !== null) {
      ctx.line(`copy ${LEGACY_MANIFEST} -> ${MANIFEST} (contents preserved; legacy file retained for existing references)`);
      ctx.line(`Existing readers still use ${LEGACY_MANIFEST}; the two files are not synchronized. Update author references explicitly before retiring the legacy file.`);
    }
    if (needsRuntime) ctx.line('+++ runtime/ (self-contained local package dependency)');
    for (const edit of inspected) if (hash(await fs.readFile(await projectFile(p, edit.file), 'utf8')) !== hash(edit.before)) throw new Error('Source changed during migration planning; retry');
    if (legacy !== null && await fs.readFile(await projectFile(p, manifest), 'utf8') !== legacy) throw new Error('Manifest changed during migration planning; retry');
    if (needsRuntime) await copyAppRuntime(core, workspace, path.join(p.dir, 'runtime'), files => {
      for (const file of files) ctx.line(`+++ runtime/${file} (new dependency file)`);
    });
    for (const edit of edits) { await fs.writeFile(await projectFile(p, edit.file), edit.after); ctx.line(`migrated ${edit.file}`); }
    if (legacy !== null) await fs.writeFile(path.join(p.dir, MANIFEST), legacy, { flag: 'wx' });
    ctx.line('Migration complete. Refresh the project dependency lock with pnpm install before building.');
  } finally { await handle.close(); await fs.unlink(lock); }
}
