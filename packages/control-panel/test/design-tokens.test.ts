// Intent: the control panel has one source of truth for every visual value (task "Design tokens in three tiers").
// A literal colour, radius, shadow, z-index, duration or font size belongs in a token definition, never in a component rule.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const ui = new URL('../ui/', import.meta.url);
// The panel's own stylesheets. The Debug board plugin ships its own and is out of scope.
const PANEL_STYLESHEETS = [
  'design-system.css', 'design-system/components.css', 'design-system/gallery.css', 'style.css', 'hands.css', 'calibration.css',
  'console-layout.css', 'error-dialog.css', 'panel-extensions.css', 'panel-reload.css',
];

const LENGTH = /(?<![\w.-])-?\d*\.?\d+(?:px|rem|em|%|vh|vw|ch)(?![\w-])/;
const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\(/;
const TIME = /(?<![\w.-])\d*\.?\d+m?s(?![\w-])/;
const withoutVars = (value: string) => value.replace(/var\((?:[^()]|\([^()]*\))*\)/g, 'V');
const withoutCalc = (value: string) => value.replace(/calc\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, 'C');

interface Literal { file: string; selector: string; property: string; kind: string; value: string }

/** Token definitions are custom properties declared on :root, :host or a theme selector; everything else is a component rule. */
const isTokenBlock = (selector: string) => selector.split(',').every(part => /^\s*(?::root|:host)(?:\[data-theme="(?:light|dark)"\]|\(\[data-theme="(?:light|dark)"\]\)|:not\(\[data-theme="light"\]\)|\(:not\(\[data-theme="light"\]\)\))?\s*$/.test(part));

function findLiterals(file: string, css: string): Literal[] {
  const found: Literal[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const stack: string[] = [];
  let buffer = '';
  const declarations = (block: string, selector: string) => {
    for (const declaration of block.split(';')) {
      const colon = declaration.indexOf(':');
      if (colon < 0) continue;
      const property = declaration.slice(0, colon).trim().toLowerCase(), value = declaration.slice(colon + 1).trim();
      const report = (kind: string) => found.push({ file, selector: selector.trim().replace(/\s+/g, ' '), property, kind, value });
      if (property.startsWith('--') && isTokenBlock(selector)) continue;
      const bare = withoutCalc(withoutVars(value));
      if (COLOR.test(value)) report('colour');
      if (/radius/.test(property) && LENGTH.test(bare)) report('radius');
      if (property === 'box-shadow' && !/^(?:none|inherit|initial|unset)$/.test(value) && !/^var\(--xrb-shadow-[\w-]+\)(?:\s*,\s*var\(--xrb-shadow-[\w-]+\))*$/.test(value)) report('shadow');
      if (property === 'z-index' && /\d/.test(bare)) report('z-index');
      if (/^(?:transition|animation)(?:-duration|-delay)?$/.test(property) && TIME.test(bare) && !/(?<![\w.-])0s\b/.test(bare)) report('duration');
      if (property === 'font-size' && LENGTH.test(bare)) report('font size');
      if (property === 'font' && /(?:^|\s)-?\d*\.?\d+(?:px|rem|em)\b/.test(bare)) report('font size');
    }
  };
  for (const char of text) {
    if (char === '{') { stack.push(buffer.trim()); buffer = ''; }
    else if (char === '}') {
      const selector = stack.pop() ?? '';
      if (buffer.trim() && !selector.startsWith('@')) declarations(buffer, selector);
      buffer = '';
    } else buffer += char;
  }
  return found;
}

test('no panel stylesheet holds a literal colour, radius, shadow, z-index, duration or font size outside token definitions', () => {
  const offenders = PANEL_STYLESHEETS.flatMap(file => findLiterals(file, readFileSync(new URL(file, ui), 'utf8')));
  assert.deepEqual(offenders.map(o => `${o.file}: ${o.selector.slice(0, 60)} { ${o.property}: ${o.value.slice(0, 60)} } is a literal ${o.kind}`), []);
});

test('the guard names each kind of literal a new rule could add', () => {
  const rule = (declaration: string) => findLiterals('sample.css', `.card { ${declaration} }`).map(o => o.kind);
  assert.deepEqual(rule('color: #1a2230'), ['colour']);
  assert.deepEqual(rule('background: rgb(0 0 0 / .5)'), ['colour']);
  assert.deepEqual(rule('border-radius: 6px'), ['radius']);
  assert.deepEqual(rule('box-shadow: 0 6px 18px rgba(0,0,0,.3)'), ['colour', 'shadow']);
  assert.deepEqual(rule('box-shadow: 0 2px 4px var(--xrb-text-primary)'), ['shadow']);
  assert.deepEqual(rule('z-index: 40'), ['z-index']);
  assert.deepEqual(rule('transition: opacity .15s'), ['duration']);
  assert.deepEqual(rule('animation: spin 1s linear infinite'), ['duration']);
  assert.deepEqual(rule('font-size: .9rem'), ['font size']);
  assert.deepEqual(rule('font: 600 13px var(--font-sans)'), ['font size']);
  // Tokens, keywords and derived values stay legal.
  assert.deepEqual(rule('color: var(--xrb-text-primary); border-radius: var(--xrb-radius-md); box-shadow: var(--xrb-shadow-overlay); z-index: var(--xrb-z-menu); transition: opacity var(--xrb-duration-fast) ease; font-size: var(--xrb-font-size-sm); border-radius: 0; box-shadow: none; z-index: auto; font-size: calc(var(--xrb-font-size-sm) * 1.1)'), []);
  assert.deepEqual(findLiterals('sample.css', ':root { --xrb-surface-page: #f4f6f9; --xrb-radius-md: 6px; --xrb-z-menu: 50 }'), []);
  assert.deepEqual(findLiterals('sample.css', '.card { --local: #f4f6f9 }').map(o => o.kind), ['colour']);
  assert.deepEqual(findLiterals('sample.css', '@media (max-width: 800px) { .card { border-radius: 6px } }').map(o => o.kind), ['radius']);
});

test('the three tiers exist and a theme maps only semantic tokens', () => {
  const system = readFileSync(new URL('design-system.css', ui), 'utf8');
  for (const tier of ['Tier 1: primitive tokens', 'Tier 2: semantic tokens', 'Tier 3: component and layout tokens']) assert.ok(system.includes(tier), tier);
  const dark = /:root\[data-theme="dark"\], :host\(\[data-theme="dark"\]\) \{([^}]*)\}/.exec(system)?.[1] ?? '';
  const names = [...dark.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)];
  assert.ok(names.length > 20, 'the dark theme maps the semantic tokens');
  for (const [, name, value] of names) {
    assert.match(name, /^--xrb-/, `${name} is a semantic token, not an alias`);
    assert.ok(/^var\(--xrb-[\w-]+\)$/.test(value.trim()) || name.includes('glyph'), `${name} maps a primitive instead of holding a literal`);
  }
  // Aliases hold no value of their own.
  const aliases = /Aliases: [^\n]*\n:root, :host \{([^}]*)\}/.exec(system)?.[1] ?? '';
  const pairs = [...aliases.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)];
  assert.ok(pairs.some(([, name]) => name === '--bg') && pairs.some(([, name]) => name === '--accent'));
  for (const [, name, value] of pairs) assert.match(value.trim(), /^var\(--xrb-[\w-]+\)$/, `${name} aliases a semantic token`);
});

// Source: a token that refers to itself is invalid and silently drops the declaration that reads it (the colour picker's hue track).
function declarations(block: string) {
  return new Map([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()] as const));
}
function themeBlocks() {
  const system = readFileSync(new URL('design-system.css', ui), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const roots = [...system.matchAll(/(?:^|\n):root, :host \{([^}]*)\}/g)].map(m => m[1]);
  const dark = /:root\[data-theme="dark"\], :host\(\[data-theme="dark"\]\) \{([^}]*)\}/.exec(system)?.[1] ?? '';
  const auto = /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\), :host\(:not\(\[data-theme="light"\]\)\) \{([^}]*)\}/.exec(system)?.[1] ?? '';
  const light = declarations(roots.join('\n'));
  return { system, light, dark: declarations(dark), auto: declarations(auto) };
}
function resolveToken(name: string, theme: Map<string, string>, base: Map<string, string>, seen = new Set<string>()): string {
  assert.ok(!seen.has(name), `${name} refers to itself through ${[...seen].join(' > ')}`);
  const value = theme.get(name) ?? base.get(name);
  assert.ok(value !== undefined, `${name} is not defined`);
  return value.replace(/var\((--[\w-]+)(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (_, inner, fallback) => (fallback !== undefined && !theme.has(inner) && !base.has(inner) ? fallback : resolveToken(inner, theme, base, new Set([...seen, name]))));
}

test('every token definition and every fallback-less read in a rule resolves to a declared token, in light and dark', () => {
  const { light, dark } = themeBlocks();
  const darkTheme = new Map([...light, ...dark]);
  for (const name of light.keys()) { resolveToken(name, light, light); resolveToken(name, darkTheme, light); }
  const declared = new Set(PANEL_STYLESHEETS.flatMap(file => [...readFileSync(new URL(file, ui), 'utf8').matchAll(/(--xrb-[\w-]+)\s*:/g)].map(m => m[1])));
  for (const file of PANEL_STYLESHEETS) {
    const css = readFileSync(new URL(file, ui), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, name] of css.matchAll(/var\((--xrb-[\w-]+)\)/g)) assert.ok(declared.has(name), `${file} reads ${name}, which no stylesheet declares`);
  }
  assert.match(resolveToken('--xrb-gradient-hue', light, light), /^linear-gradient\(to right, #f00,/);
});

test('System mirrors Dark, and the old names keep the values they had before the tiers', () => {
  const { light, dark, auto } = themeBlocks();
  const tokens = (m: Map<string, string>) => [...m].filter(([name]) => name !== 'color-scheme');
  assert.deepEqual(tokens(auto), tokens(dark));
  const darkTheme = new Map([...light, ...dark]);
  assert.equal(resolveToken('--rebuild', light, light), '#7a45c9');
  assert.equal(resolveToken('--rebuild', darkTheme, light), '#b99bff');
  assert.equal(resolveToken('--err-soft', light, light), '#fbe3e0');
  assert.equal(resolveToken('--err-soft', darkTheme, light), '#3b1b18');
});
