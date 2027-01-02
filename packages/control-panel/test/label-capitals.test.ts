// Every label a person reads starts with a capital letter (docs/ui-components.md, Labels). This reads the panel's source,
// the embedded plugins' page code and their manifests, and fails on a shown label that starts with a small letter.
// A value keeps its spelling: an id, a file name, a unit, an address, a name such as adb. One that must start small is
// listed in ALLOWED or carries `label-case: value` on its line.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
const REPO = path.resolve(import.meta.dirname, '../../..');
import { HAND_STATE_STATUS, JOB_STATUS, PREREQUISITE_STATUS, RUN_OUTCOME_STATUS, STATUS_LISTS } from '../ui/design-system/status-words.ts';

const PANEL_UI = path.join(REPO, 'packages/control-panel/ui');
const EMBEDDED = path.join(REPO, 'embedded/plugins');
const SOURCE = /\.(tsx|ts|js|mjs)$/;
const SKIP_DIRS = new Set(['node_modules', 'test', 'tests', 'dist', 'vendor', 'vendored', 'assets', 'native', 'samples']);

/** Words that are names or values and start small on purpose. */
const ALLOWED = new Set(['adb', 'npm', 'pnpm', 'git', 'gh', 'node', 'macOS', 'iOS', 'iPhone', 'iPad', 'npx', 'xrb']);

const small = (text: string) => /^[a-z]/.test(text) && !ALLOWED.has(text.split(/[\s.,:;(/-]/)[0]);

/** A shown label in source: a prop, an object field or JSX text that the panel draws as words. */
const SITES: { name: string; pattern: RegExp }[] = [
  { name: 'summary text', pattern: /<summary[^>]*>([^<{]+)/g },
  { name: 'summary prop', pattern: /\bsummary=(?:"([^"]+)"|\{'([^']+)'\})/g },
  { name: 'Badge text', pattern: /<Badge\b[^>]*>([^<{]+)</g },
  { name: 'field label', pattern: /<(?:SelectField|Field|Input|Switch|Check|Toggle|Radio|Number|NumberSlider|Select|Segmented)\b[^>]*?\blabel=(?:"([^"]+)"|\{'([^']+)'\})/g },
  { name: 'meta or heading prop', pattern: /\b(?:meta|heading)=(?:"([^"]+)"|\{'([^']+)'\})/g },
  { name: 'word field', pattern: /\b(?:word|meta)\s*:\s*'([^']*)'/g },
];

function sources(dir: string, into: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name)) sources(path.join(dir, entry.name), into); }
    else if (SOURCE.test(entry.name) && !/\.(test|d)\.(ts|mjs)$/.test(entry.name)) into.push(path.join(dir, entry.name));
  }
  return into;
}

function findings(files: string[]) {
  const found: string[] = [];
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      if (line.includes('label-case: value') || /^\s*(\/\/|\*|\/\*)/.test(line)) return;
      for (const { name, pattern } of SITES) {
        for (const match of line.matchAll(pattern)) {
          const text = (match[1] ?? match[2] ?? '').trim();
          if (text && small(text)) found.push(`${path.relative(REPO, file)}:${index + 1} ${name}: ${text}`);
        }
      }
    });
  }
  return found;
}

test('a label the panel shows starts with a capital letter', () => {
  const files = sources(PANEL_UI);
  // The plugins' own pages (their browser code), not the samples they ship.
  for (const plugin of fs.readdirSync(EMBEDDED)) for (const sub of ['browser', 'ui', 'src']) {
    const dir = path.join(EMBEDDED, plugin, sub);
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) sources(dir, files);
  }
  assert.deepEqual(findings(files), []);
});

test('a manifest label, hint and title start with a capital letter', () => {
  const bad: string[] = [];
  for (const plugin of fs.readdirSync(EMBEDDED)) {
    const file = path.join(EMBEDDED, plugin, 'xrb-plugin.json');
    if (!fs.existsSync(file)) continue;
    const walk = (value: unknown, where: string) => {
      if (Array.isArray(value)) value.forEach((item, index) => walk(item, `${where}[${index}]`));
      else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) {
        if (['label', 'hint', 'title', 'description'].includes(key) && typeof item === 'string' && small(item)) bad.push(`${plugin} ${where}.${key}: ${item}`);
        else walk(item, `${where}.${key}`);
      }
    };
    walk(JSON.parse(fs.readFileSync(file, 'utf8')), '');
  }
  assert.deepEqual(bad, []);
});

test('every word of the status lists starts with a capital letter and every list is drawn on the Status words page', () => {
  for (const [name, list] of Object.entries(STATUS_LISTS)) for (const [id, { word }] of Object.entries(list)) assert.match(word, /^[A-Z]/, `${name}: ${id} reads ${word}`);
  assert.deepEqual(Object.values(STATUS_LISTS), [JOB_STATUS, RUN_OUTCOME_STATUS, HAND_STATE_STATUS, PREREQUISITE_STATUS]);
});

test('the check finds a planted small-letter label', () => {
  const planted = path.join(REPO, 'packages/control-panel/ui/gallery/pages/__planted.tsx');
  try {
    fs.writeFileSync(planted, 'export const x = <details><summary>output</summary><Badge>stopped</Badge></details>;\n');
    assert.equal(findings([planted]).length, 2);
  } finally { fs.rmSync(planted, { force: true }); }
});
