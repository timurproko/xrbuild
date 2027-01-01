#!/usr/bin/env node
// Guard: repository code allocates temporary folders only through the one test helper (tools/test-runner/temp.mjs) or
// an individually reviewed production entry below. Import- and alias-aware: node:fs / node:fs/promises / node:os in
// default, namespace, named, renamed, destructured, require and dynamic-import forms. Strings (generated fixture
// source) are data, not calls. There is no grandfathered test file and no folder-wide exemption.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript-5';

export const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APIS = new Set(['mkdtemp', 'mkdtempSync', 'tmpdir']);
const MODULES = new Map([['fs', 'fs'], ['node:fs', 'fs'], ['fs/promises', 'fs'], ['node:fs/promises', 'fs'], ['os', 'os'], ['node:os', 'os']]);

/**
 * Reviewed entries: exact file, API and count, with the owner and lifetime that make the use correct. Adding a use
 * means changing (and reviewing) its entry, never widening a folder.
 */
export const REVIEWED = [
  { file: 'tools/test-runner/temp.mjs', api: 'mkdtemp', count: 1, reason: 'the one test allocator (async): below the managed run, registered before writes' },
  { file: 'tools/pc-checks/clip-probe.mjs', api: 'mkdtemp', count: 1, reason: 'Debug Tests decode scratch on the PC under test; removed in the same call' },
  { file: 'tools/pc-checks/clip-probe.mjs', api: 'tmpdir', count: 1, reason: 'the parent of that scratch folder' },
  { file: 'tools/test-runner/temp.mjs', api: 'mkdtempSync', count: 1, reason: 'the one test allocator (sync facade), same registration' },
  { file: 'packages/control-panel/src/build-pipeline.ts', api: 'mkdtemp', count: 1, reason: 'delivery staging inside the selected output folder; the pipeline transaction removes it' },
  { file: 'packages/control-panel/src/desktop-installer.ts', api: 'mkdtemp', count: 1, reason: 'installer generation inside its durable storage root' },
  { file: 'packages/control-panel/src/embedded-inputs.ts', api: 'mkdtemp', count: 1, reason: 'embedded build generation inside the workspace state root (outcome 4 retention)' },
  { file: 'packages/control-panel/src/embedded-project-output.ts', api: 'mkdtemp', count: 1, reason: 'project output generation inside the workspace (outcome 4 retention)' },
  { file: 'packages/control-panel/src/job-staging.ts', api: 'mkdtemp', count: 1, reason: 'one marked publication/source/package stage per running job inside the workspace build root, disposed when the job ends' },
  { file: 'packages/control-panel/src/host-build.ts', api: 'mkdtemp', count: 1, reason: 'host runtime generation inside the host state root' },
  { file: 'packages/control-panel/src/hosted-artifact.ts', api: 'mkdtemp', count: 1, reason: 'verified artifact generation inside the selected output folder' },
  { file: 'packages/control-panel/src/native-dependencies.ts', api: 'mkdtemp', count: 1, reason: 'native dependency generation inside its managed root' },
  { file: 'packages/control-panel/src/features/packaging/service.ts', api: 'tmpdir', count: 1, reason: 'fixed bounded consumer cache: one xrb-icons default icon cache' },
  { file: 'packages/control-panel/src/panel.ts', api: 'mkdtemp', count: 2, reason: 'installed development launcher verification and the controller models the Pointer preview draws, both under the panel-user runtime state root; each is removed when its readback or the panel ends' },
  { file: 'packages/control-panel/src/features/run/launch-core.ts', api: 'mkdtemp', count: 1, reason: 'the staged controller models of one headset run under the panel-user runtime state root, moved here from panel.ts with the launch; removed when its run ends' },
  { file: 'packages/control-panel/src/headset-dev-prewarm.ts', api: 'mkdtemp', count: 1, reason: 'one owned IPC worker cache under panel-user state; cleared on cancellation and child close' },
  { file: 'packages/control-panel/src/plugin-config.ts', api: 'mkdtemp', count: 2, reason: 'atomic config write staging beside the config file' },
  { file: 'packages/control-panel/src/preview-browser.ts', api: 'tmpdir', count: 1, reason: 'one browser preview profile per open, moved here from panel.ts with the browser launch' },
  { file: 'packages/control-panel/src/project-build.ts', api: 'mkdtemp', count: 1, reason: 'project build generation inside the workspace (outcome 4 retention)' },
  { file: 'packages/control-panel/src/source-export.ts', api: 'mkdtemp', count: 1, reason: 'source export generation inside the caller-owned work folder' },
  { file: 'packages/control-panel/src/source-staging.ts', api: 'mkdtemp', count: 1, reason: 'native staging beside the staged folder, removed by its transaction' },
  { file: 'packages/control-panel/src/update-backup.ts', api: 'mkdtemp', count: 1, reason: 'the temporary Git index for one held-file backup, removed in finally' },
  { file: 'packages/control-panel/src/update-backup.ts', api: 'tmpdir', count: 1, reason: 'the temporary Git index for one held-file backup, removed in finally' },
  { file: 'packages/control-panel/src/update-held-review.ts', api: 'mkdtemp', count: 1, reason: 'two copies for one held-file diff, removed in finally' },
  { file: 'packages/control-panel/src/update-held-review.ts', api: 'tmpdir', count: 1, reason: 'two copies for one held-file diff, removed in finally' },
  { file: 'packages/control-panel/src/update-live.ts', api: 'mkdtemp', count: 1, reason: 'the temporary Git index for one merge preparation, removed in finally' },
  { file: 'packages/control-panel/src/update-live.ts', api: 'tmpdir', count: 1, reason: 'the temporary Git index for one merge preparation, removed in finally' },
  { file: 'packages/control-panel/src/update-checkout.ts', api: 'mkdtemp', count: 2, reason: 'update preparation beside the checkout it replaces, and a scratch folder for the three-way merge inputs removed in the same call' },
  { file: 'packages/control-panel/src/update-checkout.ts', api: 'tmpdir', count: 1, reason: 'the scratch folder holds merge inputs for one call and is removed in its finally block' },
  { file: 'packages/control-panel/src/workspace.ts', api: 'mkdtemp', count: 1, reason: 'new-workspace staging beside its destination' },
  { file: 'packages/desktop-package/src/packager.ts', api: 'mkdtemp', count: 2, reason: 'desktop package generations inside the caller-owned work folder' },
  { file: 'tools/fetch-deps/fetch-deps.mjs', api: 'mkdtemp', count: 1, reason: 'fresh download cache inside the dependency root, replaced atomically' },
  { file: 'tools/preview-readme/preview-readme.mjs', api: 'tmpdir', count: 1, reason: 'one fixed readme-preview file overwritten per run; the opener must still read it after exit' },
  // Native test bridge: a standalone script (no node:test context, outside every package) started with an explicit
  // scratch argument or XRB_TEST_ROOT (asserted, no system-temp fallback); it removes its folder in finally.
  { file: 'native/prerequisite-tests/dialog-help.fixture.mjs', api: 'mkdtemp', count: 1, bridge: true, reason: 'CEF dialog bridge runtime below the explicit scratch argument or XRB_TEST_ROOT, removed in finally' },
];

/** Native fixture sites: they use the process TEMP, which the runner and native:check point at the owned run. */
export const REVIEWED_NATIVE = [
  { file: 'native/host/tests/host_tests.cpp', api: 'GetTempPathW', count: 1, reason: 'one fixed recording file in the process TEMP; host tests run with TEMP pointing at the run' },
  { file: 'native/host/tests/host_tests.cpp', api: 'temp_directory_path', count: 1, reason: 'one per-run video folder in the process TEMP, removed by the test; host tests run with TEMP pointing at the run' },
];
const NATIVE = /\.(?:c|cc|cpp|cxx|h|hh|hpp)$/, NATIVE_API = /\b(GetTempPath2?[AW]?|temp_directory_path)\b/g;

const SOURCE = /\.(?:[cm]?[jt]s|tsx)$/;
/** Tracked JavaScript/TypeScript of public tests, helpers, tools, embedded and native fixture code. */
export function trackedSources(root = repository) {
  return execFileSync('git', ['ls-files', '--', 'packages', 'tools', 'embedded', 'native', 'templates'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split(/\r?\n/).filter(file => SOURCE.test(file) && !/(^|\/)(node_modules|third_party|dist|build)\//.test(file) && !file.endsWith('.d.ts') && !file.endsWith('.d.mts'));
}

/** Tracked native sources outside vendored third-party trees. */
export function nativeSources(root = repository) {
  return execFileSync('git', ['ls-files', '--', 'native'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split(/\r?\n/).filter(file => NATIVE.test(file) && !/(^|\/)(third_party|build)\//.test(file));
}

const kindOf = file => file.endsWith('.tsx') ? ts.ScriptKind.TSX : /\.[cm]?ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
const moduleName = node => node && ts.isStringLiteralLike(node) ? MODULES.get(node.text) : undefined;
/** `require('os')` or `await import('os')` (also `(await import('os')).default`) → module kind. */
function moduleExpression(node) {
  while (node && (ts.isParenthesizedExpression(node) || ts.isAwaitExpression(node))) node = node.expression;
  if (!node) return undefined;
  if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(node.expression) && node.expression.text === 'require') && node.arguments.length === 1) return moduleName(node.arguments[0]);
  if (ts.isPropertyAccessExpression(node) && (node.name.text === 'default' || node.name.text === 'promises')) return moduleExpression(node.expression);
  return undefined;
}

/** Every direct temporary-folder API use in one source text: `{ api, line }`. */
export function findTempUses(text, file = 'source.ts') {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kindOf(file));
  const modules = new Set(), functions = new Map(), uses = [];
  const bindObject = (pattern, kind) => {
    for (const element of pattern.elements) {
      const key = (element.propertyName ?? element.name);
      const name = key && (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) ? key.text : undefined;
      if (!name) continue;
      if (APIS.has(name) && ts.isIdentifier(element.name)) functions.set(element.name.text, name);
      else if (name === 'promises' && kind === 'fs') { if (ts.isIdentifier(element.name)) modules.add(element.name.text); else if (ts.isObjectBindingPattern(element.name)) bindObject(element.name, kind); }
      else if (name === 'default' && ts.isIdentifier(element.name)) modules.add(element.name.text);
    }
  };
  // Pass 1: bindings. Imports, require/dynamic import assignments, and destructuring/aliasing of a known module.
  const bind = node => {
    if (ts.isImportDeclaration(node) && node.importClause) {
      const kind = moduleName(node.moduleSpecifier);
      if (kind) {
        const clause = node.importClause;
        if (clause.name) modules.add(clause.name.text);
        const bindings = clause.namedBindings;
        if (bindings && ts.isNamespaceImport(bindings)) modules.add(bindings.name.text);
        if (bindings && ts.isNamedImports(bindings)) for (const spec of bindings.elements) {
          const imported = (spec.propertyName ?? spec.name).text;
          if (APIS.has(imported)) functions.set(spec.name.text, imported);
          else if (imported === 'promises' || imported === 'default') modules.add(spec.name.text);
        }
      }
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference) && moduleName(node.moduleReference.expression)) modules.add(node.name.text);
    else if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = node.initializer;
      const kind = moduleExpression(init) ?? (ts.isIdentifier(init) && modules.has(init.text) ? 'alias' : undefined)
        ?? (ts.isPropertyAccessExpression(init) && init.name.text === 'promises' && ts.isIdentifier(init.expression) && modules.has(init.expression.text) ? 'fs' : undefined);
      if (kind) {
        if (ts.isIdentifier(node.name)) modules.add(node.name.text);
        else if (ts.isObjectBindingPattern(node.name)) bindObject(node.name, kind === 'alias' ? 'fs' : kind);
      } else if (ts.isIdentifier(node.name) && ts.isIdentifier(init) && functions.has(init.text)) functions.set(node.name.text, functions.get(init.text));
      else if (ts.isIdentifier(node.name) && ts.isPropertyAccessExpression(init) && APIS.has(init.name.text) && (ts.isIdentifier(init.expression) && modules.has(init.expression.text) || moduleExpression(init.expression))) functions.set(node.name.text, init.name.text);
    }
    ts.forEachChild(node, bind);
  };
  // Two passes so an alias declared after another alias (in source order) is still bound.
  bind(source); bind(source);
  const line = node => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const record = (api, node) => uses.push({ api, line: line(node) });
  const visit = node => {
    if (ts.isPropertyAccessExpression(node) && APIS.has(node.name.text)) {
      const target = node.expression;
      if (ts.isIdentifier(target) && modules.has(target.text) || moduleExpression(target)
        || ts.isPropertyAccessExpression(target) && target.name.text === 'promises' && ts.isIdentifier(target.expression) && modules.has(target.expression.text)) record(node.name.text, node);
    } else if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) && APIS.has(node.argumentExpression.text)
      && (ts.isIdentifier(node.expression) && modules.has(node.expression.text) || moduleExpression(node.expression))) record(node.argumentExpression.text, node);
    else if (ts.isIdentifier(node) && functions.has(node.text)) {
      const parent = node.parent;
      // A use is a reference that is not the binding itself (import specifier, destructuring name, declaration name).
      const binding = ts.isImportSpecifier(parent) || ts.isBindingElement(parent) || ts.isVariableDeclaration(parent) && parent.name === node
        || ts.isPropertyAccessExpression(parent) && parent.name === node || ts.isPropertyAssignment(parent) && parent.name === node;
      if (!binding) record(functions.get(node.text), node);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return uses;
}

/** Findings for the whole repository (or the given files): unreviewed uses and reviewed counts that changed. */
export function checkTempUsage({ root = repository, files = trackedSources(root), reviewed = REVIEWED, native = nativeSources(root), reviewedNative = REVIEWED_NATIVE } = {}) {
  const findings = [], counts = new Map();
  const nativeCounts = new Map();
  for (const file of native) {
    let text;
    try { text = readFileSync(path.join(root, file), 'utf8'); } catch { continue; }
    for (const match of text.matchAll(NATIVE_API)) nativeCounts.set(`${file}\0${match[1]}`, (nativeCounts.get(`${file}\0${match[1]}`) ?? 0) + 1);
  }
  const nativeAllowed = new Map(reviewedNative.map(entry => [`${entry.file}\0${entry.api}`, entry]));
  for (const [key, seen] of nativeCounts) {
    const entry = nativeAllowed.get(key), [file, api] = key.split('\0');
    if (!entry) findings.push(`${file}: direct native ${api} (${seen}) — native fixtures use the process TEMP only through a reviewed entry`);
    else if (entry.count !== seen) findings.push(`${file}: ${api} is used ${seen} time(s), reviewed for ${entry.count}: review the change and update its entry`);
  }
  const allowed = new Map(reviewed.map(entry => [`${entry.file}\0${entry.api}`, entry]));
  for (const file of files) {
    let text;
    try { text = readFileSync(path.join(root, file), 'utf8'); } catch { continue; }
    if (!/mkdtemp|tmpdir/.test(text)) continue;
    for (const use of findTempUses(text, file)) {
      const key = `${file}\0${use.api}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!allowed.has(key)) findings.push(`${file}:${use.line}: direct ${use.api} — allocate test folders with temporaryDirectory from @xr-build/test-runner/temp (embedded: @xr-build/plugin-api/testing-temp)`);
    }
  }
  for (const [key, entry] of allowed) {
    const seen = counts.get(key) ?? 0;
    if (seen !== entry.count && files.includes(entry.file)) findings.push(`${entry.file}: ${entry.api} is used ${seen} time(s), reviewed for ${entry.count}: review the change and update its entry`);
  }
  return findings;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const findings = checkTempUsage();
  for (const finding of findings) console.error(finding);
  if (findings.length) { console.error(`${findings.length} direct temporary-folder use(s).`); process.exitCode = 1; }
  else console.log('temp usage: only the test helper and reviewed production entries allocate temporary folders');
}
