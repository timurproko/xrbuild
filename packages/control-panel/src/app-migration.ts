// Explicit, conservative source migration. Browsing/discovery never calls this module's writer.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { copyAppRuntime } from './app-runtime.ts';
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

const names: Record<string, string> = {
  mountXrbApp: 'mountApp', MountXrbAppOptions: 'MountAppOptions', XrbAppMount: 'AppMount',
  createXrbApp: 'createApp', XrbAppRuntime: 'AppRuntime', XrbAppFrame: 'AppFrame', XrbAppOptions: 'AppOptions',
  createXrb: 'createRuntime', XrbOptions: 'RuntimeOptions', XrbView: 'RuntimeView', Xrb: 'Runtime',
  useXrb: 'useRuntime', useXrbFrame: 'useFrame', useXrbHands: 'useHands', useXrbPointer: 'usePointer', useXrbTarget: 'useTarget', xrb: 'runtime',
};
const packages = new Map([
  ['@xr-build/sdk', '@app/runtime'], ['@xr-build/react', '@app/runtime/react'],
  ['@xr-build/ui-kit', '@app/runtime/ui'], ['@xr-build/ui-kit/react', '@app/runtime/ui/react'],
  ['@xr-build/ui-kit/theme-choices', '@app/runtime/ui/theme-choices'],
]);
/** Edit code tokens and exact dependency/manifest references, never author paths, selectors or string data. */
export function neutralAppSource(text: string, fileName = 'source.ts', projectDir?: string, renameIdentifiers = true): string {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const replacements: Array<{ start: number; end: number; value: string }> = [];
  const bindings = new Map<string, Set<string>>();
  const visit = (node: ts.Node) => {
    if (renameIdentifiers && ts.isIdentifier(node)) {
      const parent = node.parent;
      if ((ts.isVariableDeclaration(parent) || ts.isParameter(parent) || ts.isImportSpecifier(parent) || ts.isImportClause(parent) || ts.isFunctionDeclaration(parent) || ts.isClassDeclaration(parent) || ts.isBindingElement(parent)) && parent.name === node) {
        const target = Object.hasOwn(names, node.text) ? names[node.text] : node.text;
        const originals = bindings.get(target) ?? new Set<string>(); originals.add(node.text); bindings.set(target, originals);
        if (originals.size > 1) throw new Error(`Migration would collide with identifier ${target}; migrate this source explicitly`);
      }
    }
    if (renameIdentifiers && ts.isIdentifier(node) && Object.hasOwn(names, node.text)) {
      replacements.push({ start: node.getStart(source), end: node.end, value: names[node.text] });
    } else if (ts.isStringLiteralLike(node)) {
      const parent = node.parent;
      const call = ts.isCallExpression(parent) || ts.isNewExpression(parent) ? parent : null;
      const callName = call && (ts.isIdentifier(call.expression) ? call.expression.text : ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : '');
      const moduleReference = (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) && parent.moduleSpecifier === node
        || ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent) && parent.parent.argument === parent
        || !!call && call.arguments?.[0] === node && (call.expression.kind === ts.SyntaxKind.ImportKeyword || callName === 'require'
          || ts.isPropertyAccessExpression(call.expression) && ts.isIdentifier(call.expression.expression) && call.expression.expression.text === 'require' && callName === 'resolve');
      let value = moduleReference ? packages.get(node.text) : undefined;
      const fileReference = moduleReference || !!call && call.arguments?.[0] === node && ['readFile', 'readFileSync', 'open', 'openSync', 'fetch', 'URL'].includes(callName || '');
      if (fileReference && projectDir && (node.text.startsWith('.') && path.resolve(path.dirname(fileName), node.text) === path.join(projectDir, LEGACY_MANIFEST)
        || node.text === LEGACY_MANIFEST && (path.dirname(fileName) === projectDir || callName === 'fetch'))) value = node.text.replace(/xrb-project\.json$/, MANIFEST);
      if (value !== undefined) replacements.push({ start: node.getStart(source) + 1, end: node.end - 1, value });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  for (const edit of replacements.sort((a, b) => b.start - a.start)) text = text.slice(0, edit.start) + edit.value + text.slice(edit.end);
  return text;
}
function removeObject(text: string, start: number): string {
  let depth = 0, quote = '', escaped = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) return text.slice(0, start) + '{}' + text.slice(i + 1);
  }
  throw new Error('Unsupported Vite alias object; migrate this config explicitly');
}
export function neutralViteConfig(text: string, fileName = 'vite.config.js', projectDir?: string): string {
  // Only documented source-alias configurations are handled. Unknown forms fail before any write.
  text = text.replace(/^\s*\/\/.*(?:XR Build|XRB_CORE|SDK comes|app's scripts|stored here|stored in|this app's scripts|core repo|No path to the core).*\r?\n/gm, '');
  text = text.replace(/^const core = process\.env\.XRB_CORE;\r?\n/m, '')
    .replace(/^if \(!core\) throw new Error\([^\n]*\);\r?\n/m, '')
    .replace(/^const (?:sdk|source) = [^\n]*path\.join\(core,[^\n]*\);\r?\n/m, '');
  const alias = /\balias\s*:\s*\{/.exec(text);
  if (alias && /@xr-build\/(?:sdk|react|ui-kit)/.test(text)) {
    const start = alias.index + alias[0].lastIndexOf('{');
    const after = removeObject(text, start);
    const object = text.slice(start, text.length - (after.length - start - 2));
    const entries = /['"]@xr-build\/(?:sdk|react|ui-kit(?:\/react|\/theme-choices)?)['"]\s*:\s*(?:(?:sdk|source)\(['"](?:sdk|react|ui-kit)['"]\)|path\.join\(core,\s*['"]packages\/(?:sdk|react|ui-kit)\/src\/(?:index\.ts|react\/index\.ts|theme-choices\.ts)['"]\))/g;
    const body = object.slice(1, -1).replace(/\/\/[^\n]*/g, '');
    if (!entries.test(body) || body.replace(entries, '').replace(/[\s,]/g, '')) throw new Error('Custom Vite aliases require an explicit config migration');
    text = after;
  }
  text = text.replace(/\[searchForWorkspaceRoot\(process\.cwd\(\)\),\s*core\]/g, '[searchForWorkspaceRoot(process.cwd())]');
  if (!/\bpath\./.test(text)) text = text.replace(/^import path from 'node:path';\r?\n/m, '');
  if (/(?:from\s*|import\s*\()['"]@xr-build\//.test(text)) throw new Error('Runtime imports in Vite config require explicit migration');
  text = neutralAppSource(text, fileName, projectDir, false);
  if (/XRB_CORE|@xr-build|\bcore\b/.test(text.replace(/\/\/[^\n]*/g, ''))) throw new Error('Unsupported core-dependent Vite config; no files were changed');
  return text;
}
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
export async function migrateApp(core: string, workspace: string, p: Project, ctx: Pick<JobContext, 'line'>): Promise<void> {
  assertEditableProject(core, workspace, p);
  if (!p.manifest || p.origin === 'bundled' || p.workingRoot) throw new Error('Only independent workspace apps can be migrated');
  const lock = path.join(p.dir, '.runtime-migration.lock'), handle = await fs.open(lock, 'wx');
  try {
    const edits: Array<{ file: string; before: string; after: string }> = [];
    const manifest = projectManifest(p);
    if (manifest === LEGACY_MANIFEST && await fs.lstat(path.join(p.dir, MANIFEST)).then(() => true, () => false)) throw new Error('Both project manifests exist; resolve them before migrating');
    const omitted = new Set(['node_modules', '.git', 'dist', 'build', 'builds', 'runtime', '.runtime-migration.lock']);
    const visit = async (relative = '') => {
      for (const name of await fs.readdir(path.join(p.dir, relative))) {
        if (omitted.has(name)) continue;
        const next = relative ? `${relative}/${name}` : name, file = path.join(p.dir, next), stat = await fs.lstat(file);
        if (stat.isSymbolicLink() || stat.isFile() && stat.nlink !== 1) throw new Error(`Migration refuses linked source: ${next}`);
        if (stat.isDirectory()) { await visit(next); continue; }
        if (!stat.isFile() || !/\.(?:[cm]?js|jsx|ts|tsx|json|html)$/.test(name) || name === LEGACY_MANIFEST) continue;
        if (stat.size > 2 * 1024 * 1024) throw new Error(`Source too large to migrate: ${next}`);
        const before = await fs.readFile(await projectFile(p, next), 'utf8');
        if (name.endsWith('.html') && /@xr-build\/(?:sdk|react|ui-kit)/.test(before)) throw new Error(`Inline runtime source requires explicit migration: ${next}`);
        let after = /^vite\.config\./.test(name) ? neutralViteConfig(before, file, p.dir)
          : /\.(?:[cm]?js|jsx|ts|tsx)$/.test(name) ? neutralAppSource(before, file, p.dir) : before;
        if (next === 'package.json') {
          const pkg = JSON.parse(after);
          for (const group of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) if (pkg[group]) for (const name of Object.keys(pkg[group])) if (packages.has(name) || ['@app/runtime', '@app/runtime/react', '@app/runtime/ui'].includes(name)) delete pkg[group][name];
          (pkg.dependencies ??= {})['@app/runtime'] = 'file:./runtime';
          after = JSON.stringify(pkg, null, 2) + '\n';
        }
        if (before !== after) edits.push({ file: next, before, after });
      }
    };
    await visit();
    const packageEdit = edits.find(edit => edit.file === 'package.json');
    const packageText = packageEdit?.after ?? await fs.readFile(await projectFile(p, 'package.json'), 'utf8');
    const hasRuntime = await fs.lstat(path.join(p.dir, 'runtime')).then(() => true, () => false);
    if (packageEdit && hasRuntime) throw new Error('runtime/ already exists; preserve or relocate it before migration');
    const needsRuntime = JSON.parse(packageText).dependencies?.['@app/runtime'] === 'file:./runtime' && !hasRuntime;
    const legacy = manifest === LEGACY_MANIFEST ? await fs.readFile(await projectFile(p, manifest), 'utf8') : null;
    ctx.line('Migration diff (before any app source is written):');
    for (const edit of edits) {
      ctx.line(`--- ${edit.file}\n+++ ${edit.file}\n${edit.before.split('\n').map(line => `-${line}`).join('\n')}\n${edit.after.split('\n').map(line => `+${line}`).join('\n')}`);
    }
    if (legacy !== null) ctx.line(`rename ${LEGACY_MANIFEST} -> ${MANIFEST} (contents preserved)`);
    if (needsRuntime) ctx.line('+++ runtime/ (self-contained local package dependency)');
    for (const edit of edits) if (hash(await fs.readFile(await projectFile(p, edit.file), 'utf8')) !== hash(edit.before)) throw new Error('Source changed during migration planning; retry');
    if (legacy !== null && await fs.readFile(await projectFile(p, manifest), 'utf8') !== legacy) throw new Error('Manifest changed during migration planning; retry');
    if (needsRuntime) await copyAppRuntime(core, workspace, path.join(p.dir, 'runtime'), files => {
      for (const file of files) ctx.line(`+++ runtime/${file} (new dependency file)`);
    });
    for (const edit of edits) { await fs.writeFile(await projectFile(p, edit.file), edit.after); ctx.line(`migrated ${edit.file}`); }
    if (legacy !== null) { await fs.writeFile(path.join(p.dir, MANIFEST), legacy, { flag: 'wx' }); await fs.unlink(path.join(p.dir, manifest)); }
    ctx.line('Migration complete. Refresh the project dependency lock with pnpm install before building.');
  } finally { await handle.close(); await fs.unlink(lock); }
}
