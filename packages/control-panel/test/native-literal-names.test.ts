import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { holdsBuildToolName } from '../src/delivery-scan.ts';

// Sources compiled into what a package ships: the host, the headers it includes from provider-session, the plugin SDK
// header and core plugins. Their string literals reach the binaries, so the package check would refuse the build-tool
// name there; this finds it on the pull request, without a native build.
const repo = path.resolve(import.meta.dirname, '../../..');
const roots = ['native/host/src', 'native/provider-session', 'native/plugin-sdk/include', 'embedded/plugins'];
const SOURCE = /\.(?:c|cc|cpp|h|hpp)$/i;
const skip = (relative: string) => /(?:^|\/)(?:tests?|third_party|build)\//i.test(relative)
  || /^native\/provider-session\/[^/]+\.cpp$/i.test(relative); // helper executables, not packaged

async function sources(dir: string, out: string[] = []) {
  for (const entry of await fs.readdir(path.join(repo, dir), { withFileTypes: true })) {
    const relative = `${dir}/${entry.name}`;
    if (skip(relative + (entry.isDirectory() ? '/' : ''))) continue;
    if (entry.isDirectory()) await sources(relative, out);
    else if (SOURCE.test(entry.name)) out.push(relative);
  }
  return out;
}

// The compiler stores each literal NUL-terminated, which is how the package check reads strings in a binary.
const compiledName = (text: string) => holdsBuildToolName(`\0${text}\0`, true);

/** C/C++ string literal bodies (any prefix), with escapes resolved to the bytes the compiler stores. */
export function stringLiterals(code: string) {
  const out: { text: string; line: number }[] = [];
  const stripped = code.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, '')
    .replace(/^[ \t]*#[ \t]*include[^\n]*/gm, ''); // header names are not compiled in
  for (const match of stripped.matchAll(/(?:u8|[uUL])?"((?:[^"\\\n]|\\.)*)"/g))
    out.push({ text: match[1].replace(/\\(.)/g, (_, c: string) => ({ n: '\n', r: '\r', t: '\t', '0': '\0' } as Record<string, string>)[c] ?? c),
      line: stripped.slice(0, match.index).split('\n').length });
  return out;
}

test('shipped native sources carry no build-tool name in string literals', async () => {
  const findings: string[] = [];
  for (const root of roots) for (const file of await sources(root)) {
    for (const { text, line } of stringLiterals(await fs.readFile(path.join(repo, file), 'utf8')))
      if (compiledName(text)) findings.push(`${file}:${line}: "${text}"`);
  }
  assert.deepEqual(findings, [], 'use neutral app_/app- names (docs/confidentiality.md); there is no exception');
});

test('the literal check sees through prefixes and escapes, and ignores comments', () => {
  const found = stringLiterals('#include "xrb_plugin.h" // "xrb-comment"\nauto a = L"Local\\\\XRBuildHost"; /* "xrb_x" */ auto b = "app-host";')
    .filter(({ text }) => compiledName(text));
  assert.deepEqual(found, [{ text: 'Local\\XRBuildHost', line: 2 }]);
  assert.equal(stringLiterals('auto c = L"\\\\xrb_*.dll";').some(({ text }) => compiledName(text)), true, "former compatibility names fail");
  assert.equal(stringLiterals('c["xrb"] = config;').some(({ text }) => compiledName(text)), true, 'the former host block key fails');
  assert.equal(stringLiterals('c["host"] = config;').some(({ text }) => compiledName(text)), false);
});
