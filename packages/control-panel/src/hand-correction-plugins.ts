import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { containedModule, pluginEnabled, resolvePluginCatalog, type PluginCatalog } from './extension-catalog.ts';
import type { HandCorrectionDeclaration } from './hand-correction-contract.ts';

export interface CorrectionModuleClosure {
  entry: string;
  sha256: string;
  /** Server-private paths; future consumers receive checked artifacts, never these source paths. */
  files: Array<{ file: string; bytes: number; sha256: string }>;
}
const modulePath = /^(?:[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9._-]*\.(?:m?js)$/;
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

/** Parse, never evaluate. This is consistency checking for trusted code, not a sandbox. */
function imports(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  // Grammar diagnostics also reject TypeScript-only syntax in a .js/.mjs artifact.
  // This host cannot read ambient files or emit/build anything.
  const program = ts.createProgram([file], { allowJs: true, noResolve: true, noLib: true, noEmit: true }, {
    getSourceFile: name => name === file ? source : undefined, getDefaultLibFileName: () => '',
    writeFile: () => { throw new Error('Correction discovery cannot emit files'); }, getCurrentDirectory: () => '',
    getDirectories: () => [], fileExists: name => name === file, readFile: () => undefined,
    getCanonicalFileName: name => name, useCaseSensitiveFileNames: () => true, getNewLine: () => '\n',
  });
  if (program.getSyntacticDiagnostics(source).length) throw new Error('Correction module has invalid JavaScript syntax');
  const found: string[] = [];
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(node.expression) && node.expression.text === 'require'))
      throw new Error('Correction module cannot use dynamic or ambient imports');
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      if (!ts.isStringLiteral(node.moduleSpecifier) || !node.moduleSpecifier.text.startsWith('./') || !modulePath.test(node.moduleSpecifier.text.slice(2)))
        throw new Error('Correction module imports must be contained relative JavaScript files');
      found.push(node.moduleSpecifier.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return found;
}

/** Bounded static closure. expectedHash fences changed contents before a future snapshot is built. */
export async function checkCorrectionModuleClosure(root: string, entry: string, expectedHash?: string): Promise<CorrectionModuleClosure> {
  if (!modulePath.test(entry)) throw new Error('Correction module must be a contained JavaScript file');
  const rootStat = await fs.lstat(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('Correction owner root must be a plain directory');
  const files = new Map<string, { file: string; bytes: number; sha256: string }>();
  let total = 0;
  async function visit(relative: string): Promise<void> {
    if (files.has(relative)) return;
    if (files.size >= 64) throw new Error('Correction module closure has too many files');
    const file = await containedModule(root, root, relative);
    const before = await fs.lstat(file);
    if (before.size > 1024 * 1024 || total + before.size > 4 * 1024 * 1024) throw new Error('Correction module closure is oversized');
    const handle = await fs.open(file, 'r');
    let bytes: Buffer;
    try {
      const opened = await handle.stat();
      if (opened.dev !== before.dev || opened.ino !== before.ino || opened.nlink !== 1 || !opened.isFile()) throw new Error('Correction module changed while reading');
      // Bounded read even if a same-user writer grows the file after stat.
      const buffer = Buffer.alloc(1024 * 1024 + 1); let size = 0;
      while (size < buffer.length) { const read = await handle.read(buffer, size, buffer.length - size, null); if (!read.bytesRead) break; size += read.bytesRead; }
      const after = await handle.stat();
      if (size !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.nlink !== 1) throw new Error('Correction module changed while reading');
      bytes = buffer.subarray(0, size);
    } finally { await handle.close(); }
    const checkedPath = await containedModule(root, root, relative), current = await fs.lstat(checkedPath);
    if (checkedPath !== file || current.ino !== before.ino || current.dev !== before.dev || current.size !== before.size || current.mtimeMs !== before.mtimeMs)
      throw new Error('Correction module path changed');
    files.set(relative, { file: relative, bytes: bytes.length, sha256: hash(bytes) });
    total += bytes.length;
    for (const specifier of imports(relative, new TextDecoder('utf-8', { fatal: true }).decode(bytes))) {
      const dependency = path.posix.join(path.posix.dirname(relative), specifier);
      await visit(dependency);
    }
  }
  await visit(entry);
  const inventory = [...files.values()].sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : 0);
  const sha256 = hash(JSON.stringify([entry, inventory]));
  if (expectedHash !== undefined && expectedHash !== sha256) throw new Error('Correction module contents changed');
  return { entry, files: inventory, sha256 };
}

export interface HandCorrectionPlugin {
  owner: string;
  id: string;
  label: string;
  available: boolean;
  reason: string;
  declaration: HandCorrectionDeclaration;
  /** Checked source inventory, not a load/activation descriptor. Server-private. */
  closure: CorrectionModuleClosure | null;
}
export interface HandCorrectionRegistry { plugins: HandCorrectionPlugin[]; revision: string; problems: string[] }

/** Passive metadata/source parsing only. No settings writes, imports, builds, probes or capture. */
export async function handCorrectionRegistry(catalog: PluginCatalog): Promise<HandCorrectionRegistry> {
  const plugins: HandCorrectionPlugin[] = [];
  for (const plugin of catalog.plugins) {
    const declaration = plugin.meta.handCorrection;
    if (!declaration) continue;
    let closure: CorrectionModuleClosure | null = null, problem: string | null = null;
    try { closure = await checkCorrectionModuleClosure(plugin.sourceRoot, declaration.module); }
    catch { problem = 'Correction module is missing, unsafe or has an invalid dependency closure'; }
    const enabled = pluginEnabled(plugin, catalog.prefs), selected = catalog.selected.some(p => p.key === plugin.key);
    const available = enabled && selected && !problem;
    plugins.push({ owner: plugin.key, id: declaration.id, label: declaration.label, declaration, available,
      reason: !enabled ? 'Plugin is disabled' : !selected ? 'Plugin origin is ambiguous or not selected' : problem ?? 'Not started; declaration and closure checked only',
      closure: available ? closure : null });
  }
  return { plugins, revision: hash(JSON.stringify([plugins, catalog.problems])), problems: [...catalog.problems] };
}
export async function discoverHandCorrectionPlugins(core: string, workspace: string): Promise<HandCorrectionRegistry> {
  return handCorrectionRegistry(await resolvePluginCatalog(workspace, core, true));
}
