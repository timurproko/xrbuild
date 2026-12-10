import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';

const slash = p => p.replaceAll('\\', '/');
const skip = new Set(['node_modules', 'dist', 'build', '.artifacts', '.git', '.cache']);
const roots = ['packages', 'tools', 'embedded', 'native', 'templates'];
function files(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => skip.has(e.name) || e.isSymbolicLink() ? []
    : e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]);
}
function owner(root, file) {
  let dir = path.dirname(file);
  while (dir !== root && dir.startsWith(root + path.sep)) {
    if (['package.json', 'xrb-plugin.json', 'app.json', 'xrb-project.json'].some(n => fs.existsSync(path.join(dir, n)))) return dir;
    if (/^(packages|tools|native|templates)\/[^/]+$/.test(slash(path.relative(root, dir)))) return dir;
    dir = path.dirname(dir);
  }
  return root;
}
function published(exports, subpath) {
  if (typeof exports === 'string' || Array.isArray(exports)) return subpath === '.';
  if (!exports) return false;
  if (!Object.keys(exports).some(k => k.startsWith('.'))) return subpath === '.';
  return Object.entries(exports).some(([key, value]) => value !== null && (key === subpath || key.includes('*')
    && subpath.startsWith(key.split('*')[0]) && subpath.endsWith(key.split('*')[1])));
}
export function collect(root) {
  root = path.resolve(root);
  const all = roots.flatMap(n => files(path.join(root, n)));
  const packages = new Map(all.filter(f => path.basename(f) === 'package.json').map(f => {
    const json = JSON.parse(fs.readFileSync(f, 'utf8'));
    return [json.name, { ...json, dir: path.dirname(f) }];
  }).filter(([name]) => name));
  const results = [];
  for (const file of all.filter(f => /\.(?:[cm]?js|tsx?)$/.test(f))) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const from = owner(root, file), relative = slash(path.relative(root, file));
    const requires = new Set(['require']);
    function findRequires(node) {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer
        && ts.isCallExpression(node.initializer) && node.initializer.expression.getText(source) === 'createRequire') requires.add(node.name.text);
      ts.forEachChild(node, findRequires);
    }
    findRequires(source);
    const record = (node, target, kind) => results.push({ file: relative, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, target, kind });
    const check = (node, specifier, kind = 'import') => {
      if (specifier.startsWith('.')) {
        const to = path.resolve(path.dirname(file), specifier);
        const targetOwner = owner(root, /\/$/.test(specifier) ? path.join(to, '__directory__') : to);
        if (targetOwner !== from && !to.startsWith(from + path.sep) && /^(packages|tools|embedded|native|templates)\//.test(slash(path.relative(root, to)))) record(node, specifier, kind);
      } else {
        const name = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0];
        const pkg = packages.get(name);
        if (!pkg || pkg.dir === from) return;
        const sub = specifier === name ? '.' : '.' + specifier.slice(name.length);
        if (!published(pkg.exports, sub) || relative.startsWith('embedded/') && !relative.startsWith('embedded/projects/')
          && slash(path.relative(root, pkg.dir)).startsWith('packages/') && name !== '@xr-build/plugin-api') record(node, specifier, kind);
      }
    };
    const literal = n => n && (ts.isStringLiteralLike(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : null;
    function visit(n) {
      if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) check(n, n.moduleSpecifier.text);
      if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && literal(n.argument.literal)) check(n, literal(n.argument.literal));
      if (ts.isCallExpression(n)) {
        const callee = n.expression.getText(source), value = literal(n.arguments[0]);
        const resolution = ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'resolve'
          && requires.has(n.expression.expression.getText(source));
        if ((callee === 'require' || callee === 'import' || resolution) && value) check(n, value);
        if (/^(?:path\.)?(join|resolve)$/.test(callee) && /^(core|REPO|repo|CORE|\w+\.core|process\.env\.XRB_CORE)$/.test(n.arguments[0]?.getText(source))) {
          const parts = n.arguments.slice(1).map(a => literal(a) ?? (ts.isTemplateExpression(a) ? a.head.text + '*' : '*'));
          const target = parts.join('/');
          if ((/^(packages|tools)\//.test(target) || target === 'packages' || target === 'tools')
            && !/^packages\/plugin-api\/(index|testing)\.ts$/.test(target)
            && !path.resolve(root, target).startsWith(from + path.sep)) record(n, target, 'core-path');
        }
      }
      if (ts.isNewExpression(n) && n.expression.getText(source) === 'URL' && n.arguments?.[1]?.getText(source) === 'import.meta.url') {
        const value = literal(n.arguments[0]);
        if (value) check(n, value, 'url');
        else if (ts.isTemplateExpression(n.arguments[0]) && n.arguments[0].head.text.startsWith('..')) check(n, n.arguments[0].head.text + '*', 'url');
      }
      ts.forEachChild(n, visit);
    }
    visit(source);
  }
  return results;
}
export const key = ({ file, target, kind }) => `${file}|${kind}|${target}`;
export function violations(root, dataReads = []) {
  return collect(root).filter(v => !dataReads.some(d => d.file === v.file && d.target === v.target && d.kind === v.kind && d.reason?.trim()));
}
export function ratchet(actual, baseline) {
  const live = new Set(actual.map(key)), old = new Set(baseline);
  return [...actual.filter(v => !old.has(key(v))).map(v => `New boundary violation: ${v.file}:${v.line} ${v.kind} ${v.target}`),
    ...[...old].filter(k => !live.has(k)).map(k => `Stale baseline entry: ${k}; remove it from tools/module-boundaries/baseline.json`)];
}
export const repo = fileURLToPath(new URL('../../', import.meta.url));
