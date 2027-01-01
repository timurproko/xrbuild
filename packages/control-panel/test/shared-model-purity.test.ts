// Intent: the user's ask in XR2-826's approved plan (part model-ts): the shared model in ui/shared/models is pure
// TypeScript that the server and the UI both import. A model file imports only model files and reads no DOM, storage,
// network, process or node: API. Read from each file's syntax tree, so comments and strings never count.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript-5';

const models = path.join(path.dirname(fileURLToPath(import.meta.url)), '../ui/shared/models');
const SIBLING = /^\.\/[a-z0-9-]+\.(?:ts|js)$/;
const FORBIDDEN_GLOBALS = new Set([
  'window', 'document', 'globalThis', 'self', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage',
  'indexedDB', 'cookieStore', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'BroadcastChannel', 'Worker',
  'SharedWorker', 'CustomEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame',
  'matchMedia', 'getComputedStyle', 'performance', 'crypto',
  'process', 'require', 'module', 'Buffer', '__dirname', '__filename', 'Deno', 'Bun',
]);
// Storage reached through a global is caught by its name above; a storage object the page passes in is not a read of the page.
const FORBIDDEN_MEMBERS = new Set([
  'dataset', 'ownerDocument', 'style', 'classList', 'innerHTML', 'outerHTML', 'querySelector', 'querySelectorAll',
  'getElementById', 'createElement', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'sendBeacon',
]);

/** Each way a model file's source reaches outside the model folder or the page, as readable reasons. */
function purityProblems(fileName: string, source: string, siblings: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  const specifier = (spec: string) => {
    if (!SIBLING.test(spec)) problems.push(`${fileName} imports ${spec}: only sibling model files`);
    else if (!siblings.has(spec.slice(2))) problems.push(`${fileName} imports ${spec}, which is not in the model folder`);
  };
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      // A type-only import is erased before the file runs, so a package used for its types reads nothing at runtime.
      const erased = (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly === true)
        || (ts.isExportDeclaration(node) && node.isTypeOnly);
      if (!erased || SIBLING.test(node.moduleSpecifier.text)) specifier(node.moduleSpecifier.text);
    } else if (ts.isImportEqualsDeclaration(node)) {
      problems.push(`${fileName} uses import = require`);
    } else if (node.kind === ts.SyntaxKind.ImportKeyword && ts.isCallExpression(node.parent)) {
      problems.push(`${fileName} has a dynamic import`);
    } else if (ts.isIdentifier(node) && FORBIDDEN_GLOBALS.has(node.text) && !isMemberName(node)) {
      problems.push(`${fileName} uses ${node.text}`);
    } else if (ts.isPropertyAccessExpression(node) && FORBIDDEN_MEMBERS.has(node.name.text)) {
      problems.push(`${fileName} uses .${node.name.text}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2023, true));
  return problems;
}

/** A name that another object owns (`obj.window`, `{ window: 1 }`, a declared member) is not a global read. */
function isMemberName(node: ts.Identifier): boolean {
  const parent = node.parent;
  return (ts.isPropertyAccessExpression(parent) && parent.name === node)
    || (ts.isPropertyAssignment(parent) && parent.name === node)
    || ((ts.isPropertySignature(parent) || ts.isMethodSignature(parent) || ts.isPropertyDeclaration(parent) || ts.isMethodDeclaration(parent)) && parent.name === node);
}

test('every shared model file imports only model files and reads no page, storage, network, process or node API', async () => {
  const names = (await readdir(models)).filter(name => /\.(?:ts|js)$/.test(name) && !name.endsWith('.d.ts'));
  const siblings = new Set(names);
  assert.ok(names.includes('platform-state.ts'), 'the model folder is read');
  const problems: string[] = [];
  for (const name of names) problems.push(...purityProblems(name, await readFile(path.join(models, name), 'utf8'), siblings));
  assert.deepEqual(problems, []);
});

test('the purity check flags a page read, a node import and an outside import, and ignores comments and strings', () => {
  const siblings = new Set(['run-model.ts']);
  const broken = [
    "// window and fetch in a comment are fine",
    "const text = 'localStorage in a string is fine';",
    "import { runRegistry } from './run-model.ts';",
    "import { readFileSync } from 'node:fs';",
    "import type { Shape } from '@app/runtime';",
    "import { value } from '@app/runtime';",
    "import { ago } from '../shared/panel-format.js';",
    "export const width = window.innerWidth;",
    "export const cells = document.querySelectorAll('td');",
  ].join('\n');
  assert.deepEqual(purityProblems('broken.ts', broken, siblings), [
    'broken.ts imports node:fs: only sibling model files',
    'broken.ts imports @app/runtime: only sibling model files',
    'broken.ts imports ../shared/panel-format.js: only sibling model files',
    'broken.ts uses window',
    'broken.ts uses .querySelectorAll',
    'broken.ts uses document',
  ]);
});
