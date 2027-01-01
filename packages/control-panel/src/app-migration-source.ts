// Fail-closed import migration: local bindings and all author member/data schemas stay unchanged.
import ts from 'typescript-5';
import { fileURLToPath } from 'node:url';

export const legacyRuntimePackages = new Map([
  ['@xr-build/sdk', '@app/runtime'], ['@xr-build/react', '@app/runtime/react'],
  ['@xr-build/ui-kit', '@app/runtime/ui'], ['@xr-build/ui-kit/react', '@app/runtime/ui/react'],
  ['@xr-build/ui-kit/theme-choices', '@app/runtime/ui/theme-choices'],
]);
const aliases: Record<string, string> = {
  createXrb: 'createRuntime', Xrb: 'Runtime', XrbOptions: 'RuntimeOptions', XrbView: 'RuntimeView',
  useXrbHands: 'useHands', useXrbPointer: 'usePointer', useXrbTarget: 'useTarget',
};
// These adapters change options, returned members or callback frames. Import spelling alone
// cannot prove a safe conversion; the author must migrate their use sites explicitly.
const structural = new Set([
  'mountXrbApp', 'MountXrbAppOptions', 'XrbAppMount', 'createXrbApp', 'XrbAppRuntime', 'XrbAppFrame', 'XrbAppOptions',
  'useXrb', 'useXrbFrame', 'legacyOptions', 'useRuntime', 'useFrame', 'RuntimeProvider', 'RuntimeContext', 'XrbContext', 'XrbProvider',
  'mountApp', 'MountAppOptions', 'AppMount', 'createApp', 'AppRuntime', 'AppFrame', 'AppOptions',
]);
const legacyGlobal = /^__XRB_(?:HOST|HAND_POLICY|HAND_PROFILE|HAND_PROFILE_FROZEN)__$/;
let publicExports: Map<string, Set<string>> | undefined;
function exportedBy(target: string, name: string): boolean {
  if (!publicExports) {
    const entries = new Map([
      ['@app/runtime', 'index.ts'], ['@app/runtime/react', 'react/index.ts'],
      ['@app/runtime/ui', 'ui/index.ts'], ['@app/runtime/ui/react', 'ui/react/index.ts'],
      ['@app/runtime/ui/theme-choices', 'ui/theme-choices.ts'],
    ].map(([name, file]) => [name, fileURLToPath(new URL(`../../runtime/src/${file}`, import.meta.url))]));
    const program = ts.createProgram([...entries.values()], { noEmit: true, allowImportingTsExtensions: true, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ESNext, skipLibCheck: true, types: [] });
    const checker = program.getTypeChecker();
    publicExports = new Map([...entries].map(([key, file]) => {
      const source = program.getSourceFile(file), symbol = source && checker.getSymbolAtLocation(source);
      return [key, new Set(symbol ? checker.getExportsOfModule(symbol).map(item => item.name) : [])];
    }));
  }
  return publicExports.get(target)?.has(name) ?? false;
}

export function neutralAppSource(text: string, fileName = 'source.ts'): string {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const edits: Array<{ start: number; end: number; value: string }> = [];
  const problems: string[] = [];
  const problem = (node: ts.Node, reason: string) => {
    const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source));
    problems.push(`${fileName}:${line + 1}:${character + 1}: ${reason}`);
  };
  const replace = (node: ts.Node, value: string) => edits.push({ start: node.getStart(source), end: node.end, value });
  const moduleName = (node: ts.StringLiteralLike) => {
    const target = legacyRuntimePackages.get(node.text);
    if (target) edits.push({ start: node.getStart(source) + 1, end: node.end - 1, value: target });
  };
  const binding = (node: ts.ImportSpecifier | ts.ExportSpecifier, module: string) => {
    const imported = node.propertyName ?? node.name, name = imported.text;
    if (structural.has(name)) { problem(imported, `Runtime API ${name} may rely on legacy object/options/frame contracts; migrate its use sites explicitly`); return; }
    const target = Object.hasOwn(aliases, name) ? aliases[name] : undefined;
    if (!exportedBy(module, target ?? name)) { problem(imported, `No proven neutral export for ${name}; migrate this import explicitly`); return; }
    if (target) replace(imported, node.propertyName ? target : `${target} as ${node.name.text}`);
  };
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier) && legacyRuntimePackages.has(node.moduleSpecifier.text)) {
      const target = legacyRuntimePackages.get(node.moduleSpecifier.text)!;
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        if (!clause || clause.name || !clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) problem(node, 'Only explicit named runtime imports can be migrated; side effects/default/namespace imports require author review');
        else clause.namedBindings.elements.forEach(item => binding(item, target));
      } else if (!node.exportClause || !ts.isNamedExports(node.exportClause)) problem(node, 'Runtime namespace/star re-exports require author review');
      else node.exportClause.elements.forEach(item => binding(item, target));
      moduleName(node.moduleSpecifier);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteralLike(node.argument.literal) && legacyRuntimePackages.has(node.argument.literal.text)) {
      if (!node.qualifier || !ts.isIdentifier(node.qualifier) || structural.has(node.qualifier.text) || !exportedBy(legacyRuntimePackages.get(node.argument.literal.text)!, aliases[node.qualifier.text] ?? node.qualifier.text)) problem(node, 'Runtime import type requires an explicit, shape-compatible API');
      else {
        const name = node.qualifier.text;
        if (Object.hasOwn(aliases, name)) replace(node.qualifier, aliases[name]);
        moduleName(node.argument.literal);
      }
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
      || ts.isIdentifier(node.expression) && node.expression.text === 'require'
      || ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'require' && node.expression.name.text === 'resolve')
      && (node.arguments.length !== 1 || !ts.isStringLiteralLike(node.arguments[0]))) {
      problem(node, 'Computed module loading cannot be proven independent of removed runtime dependencies');
    } else if ((ts.isCallExpression(node) || ts.isNewExpression(node)) && node.arguments?.some(arg => ts.isStringLiteralLike(arg) && legacyRuntimePackages.has(arg.text))) {
      problem(node, 'Dynamic/CommonJS runtime references require explicit named-import migration');
    }
    if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && legacyGlobal.test(node.text)) problem(node, 'Legacy runtime global requires explicit author migration');
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (problems.length) throw new Error(`Migration refused before writes:\n${problems.join('\n')}`);
  for (const edit of edits.sort((a, b) => b.start - a.start)) text = text.slice(0, edit.start) + edit.value + text.slice(edit.end);
  return text;
}

/** Locate only Vite's exported literal resolve.alias, never another object's alias property. */
export function runtimeViteAlias(text: string, fileName: string): { start: number; end: number } | null {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  let processBinding = false;
  const declarations = (node: ts.Node) => {
    if ((ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node) || ts.isImportClause(node) || ts.isImportSpecifier(node) || ts.isNamespaceImport(node) || ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name && ts.isIdentifier(node.name) && node.name.text === 'process') processBinding = true;
    ts.forEachChild(node, declarations);
  };
  declarations(source);
  if (processBinding) return null;
  const imports = source.statements.filter(ts.isImportDeclaration);
  const nodePath = imports.some(node => ts.isStringLiteralLike(node.moduleSpecifier) && ['node:path', 'path'].includes(node.moduleSpecifier.text) && node.importClause?.name?.text === 'path');
  if (!nodePath) return null;
  const configFunctions = new Set(imports.flatMap(node => ts.isStringLiteralLike(node.moduleSpecifier) && node.moduleSpecifier.text === 'vite' && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)
    ? node.importClause.namedBindings.elements.filter(item => (item.propertyName ?? item.name).text === 'defineConfig').map(item => item.name.text) : []));
  const property = (object: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined => {
    if (object.properties.some(ts.isSpreadAssignment)) return;
    const matches = object.properties.filter(item => item.name && (ts.isIdentifier(item.name) || ts.isStringLiteralLike(item.name)) && item.name.text === name);
    return matches.length === 1 && ts.isPropertyAssignment(matches[0]) ? matches[0].initializer : undefined;
  };
  for (const statement of source.statements) {
    if (!ts.isExportAssignment(statement) || statement.isExportEquals) continue;
    let root = statement.expression;
    if (ts.isCallExpression(root) && ts.isIdentifier(root.expression) && configFunctions.has(root.expression.text) && root.arguments.length === 1) root = root.arguments[0];
    if (!ts.isObjectLiteralExpression(root)) continue;
    const resolve = property(root, 'resolve');
    const alias = resolve && ts.isObjectLiteralExpression(resolve) ? property(resolve, 'alias') : undefined;
    if (alias && ts.isObjectLiteralExpression(alias)) return { start: alias.getStart(source), end: alias.end };
  }
  return null;
}

/** Remaining package references may be source in an unsupported language, data or a lockfile.
 * Never guess which: report every location before removing dependencies or writing any app file. */
export function remainingRuntimeReferences(text: string, file: string, removedBindings: readonly string[] = []): string[] {
  const problems: string[] = [];
  const references = /@xr-build\/(?:sdk|react|ui-kit)(?:\/[\w./-]+)?(?![\w-])|__XRB_(?:HOST|HAND_POLICY|HAND_PROFILE|HAND_PROFILE_FROZEN)__|\b(?:VITE_)?XRB_CORE\b/;
  const pattern = new RegExp([references.source, ...removedBindings.map(name => `\\b${name}\\b`)].join('|'), 'g');
  for (const match of text.matchAll(pattern)) {
    const before = text.slice(0, match.index), line = before.split('\n').length, column = before.length - before.lastIndexOf('\n');
    problems.push(`${file}:${line}:${column}: unresolved reference ${match[0]}; update or remove it explicitly`);
  }
  return problems;
}
