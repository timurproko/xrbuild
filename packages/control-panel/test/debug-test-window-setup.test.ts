// Intent: what a Debug Test needs installed is a prerequisite: it is installed, and its license accepted, under the page's
// Prerequisites before Play. The test window holds only the test, so no test, today's or a later one, can show an install,
// an update, a license or terms in it. Read from each file's syntax tree, so comments never count.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript-5';
import { REPO } from '../src/env.ts';

const UI = path.join(REPO, 'packages/control-panel/ui');
const CHECKS = path.join(REPO, 'tools/pc-checks');
// The tools a test can need, named as an object of an install, update or repair.
const TOOL = String.raw`(?:it|them|the (?:tools?|toolchain|runtime|SDK|JDK|helper|library|license)|XR Build Dev|Android|adb|platform-tools|Gradle|Java|Meta|Packaging library)\b`;
const ASKS: [RegExp, string][] = [
  [/\blicen[cs]e/i, 'a license'],
  [/\bterms\b/i, 'terms'],
  [/\bHeadset Setup\b/i, 'Headset setup'],
  [new RegExp(String.raw`\b(?:install|reinstall|update|repair|download|set up)\s+${TOOL}`, 'i'), 'an install'],
  [/^\s*(?:Install|Update|Accept)\b/, 'an install button'],
];

/** Every text a file can put on screen: its string and template pieces and its JSX text, never a comment or a pattern. */
async function texts(file: string) {
  const source = ts.createSourceFile(file, await readFile(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : undefined);
  const found: { text: string; line: number }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node)) {
      if (node.text.trim()) found.push({ text: node.text, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { source, found };
}

test('no Debug Test window text asks for an install, an update, a license or terms', async () => {
  // A test's steps, questions, titles and failures come from the checks; the window shows them through its own copy.
  const files = [
    ...(await readdir(CHECKS)).filter(name => name.endsWith('.mjs') && !name.endsWith('.test.mjs')).map(name => path.join(CHECKS, name)),
    path.join(UI, 'features/debug/test-message.ts'),
    path.join(UI, 'features/debug/run-modal.tsx'),
  ];
  const asks: string[] = [];
  for (const file of files) {
    for (const { text, line } of (await texts(file)).found) {
      for (const [pattern, what] of ASKS) if (pattern.test(text)) asks.push(`${path.relative(REPO, file).replaceAll(path.sep, '/')}:${line} shows ${what}: ${JSON.stringify(text)}`);
    }
  }
  assert.deepEqual(asks, [], 'Move it under Prerequisites (docs/pc-checks.md, Writing a Debug Test)');
  // The check itself: an ask the old window showed, and its test app steps that stay.
  const caught = (text: string) => ASKS.some(([pattern]) => pattern.test(text));
  for (const ask of ["use Headset Setup to install or repair it", 'Finish Headset Setup', 'I accept the license', 'Install', 'Update XR Build Dev', 'Install Android platform-tools first']) assert.ok(caught(ask), ask);
  for (const step of ['Transfer and install', 'Installing the test app', 'Could not install the test app', 'XR Build Dev is not installed on this Quest.']) assert.ok(!caught(step), step);
});

test('the Debug Test window and its run carry no install control or setup state', async () => {
  const { source } = await texts(path.join(UI, 'features/debug/run-modal.tsx'));
  const imported = source.statements.filter(ts.isImportDeclaration).flatMap(node => [
    (node.moduleSpecifier as ts.StringLiteral).text,
    ...(node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings) ? node.importClause.namedBindings.elements.map(element => element.name.text) : []),
  ]);
  assert.deepEqual(imported.filter(name => /setup|prerequisite|install|Checkbox/i.test(name)), []);
  const members = async (file: string, name: string) => {
    const tree = (await texts(file)).source;
    const declaration = tree.statements.find((node): node is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(node) && node.name.text === name);
    assert.ok(declaration, `${name} in ${file}`);
    return declaration.members.map(member => member.name?.getText(tree) ?? '');
  };
  assert.deepEqual((await members(path.join(UI, 'shared/models/debug-tests.ts'), 'CheckRun')).filter(name => /setup|install|licen[cs]e|terms/i.test(name)), []);
  assert.deepEqual((await members(path.join(CHECKS, 'engine.d.mts'), 'CheckIO')).filter(name => /setup|install|licen[cs]e|terms/i.test(name)), []);
});

// What a test builds, copies, transfers, installs, exports or verifies is a Prerequisites row, made ready before Play by
// tools/pc-checks/preparation.mjs from the row's button; after Play a check only reads what was prepared. No other check
// source may ask the panel for a copy or a package, or install or remove an app on the Quest.
test('no check copies, builds, installs or removes a test app after Play: only preparation.mjs does', async () => {
  const PREPARES: [RegExp, string][] = [[/\/duplicate\b/, 'a copy of an app'], [/\/package\b/, 'a package build'], [/^(?:install|install-multiple|uninstall)$/, 'an adb install or uninstall'], [/\/source-export\b|\/export\b/, 'an export']];
  const files = (await readdir(CHECKS)).filter(name => name.endsWith('.mjs') && !name.endsWith('.test.mjs') && name !== 'preparation.mjs').map(name => path.join(CHECKS, name));
  const found: string[] = [];
  for (const file of files) for (const { text, line } of (await texts(file)).found) for (const [pattern, what] of PREPARES) if (pattern.test(text)) found.push(`${path.basename(file)}:${line} asks for ${what}: ${JSON.stringify(text)}`);
  assert.deepEqual(found, [], 'Declare it in preparationFor (tools/pc-checks/parts.mjs) and do it in preparation.mjs');
  const { source } = await texts(path.join(CHECKS, 'preparation.mjs'));
  assert.ok(source.text.includes('/duplicate') && source.text.includes("'install'"), 'the rule reads the calls preparation.mjs makes');
});
