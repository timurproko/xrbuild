import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function declarations(block: string) {
  return new Map([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()] as const));
}

/** The custom properties design-system.css declares for the light theme (every `:root, :host` block), Dark and System. */
export function themeBlocks() {
  const system = readFileSync(new URL('../../ui/design-system/design-system.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const roots = [...system.matchAll(/(?:^|\n):root, :host \{([^}]*)\}/g)].map(m => m[1]);
  const dark = /:root\[data-theme="dark"\], :host\(\[data-theme="dark"\]\) \{([^}]*)\}/.exec(system)?.[1] ?? '';
  const auto = /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\), :host\(:not\(\[data-theme="light"\]\)\) \{([^}]*)\}/.exec(system)?.[1] ?? '';
  const light = declarations(roots.join('\n'));
  return { light, dark: declarations(dark), auto: declarations(auto) };
}

/**
 * Follows a token's var() chain to its final value, `theme` first, then `base`. A token that refers to itself is invalid
 * and silently drops the declaration that reads it (the colour picker's hue track), so it fails here instead.
 */
export function resolveToken(name: string, theme: Map<string, string>, base: Map<string, string>, seen = new Set<string>()): string {
  assert.ok(!seen.has(name), `${name} refers to itself through ${[...seen].join(' > ')}`);
  const value = theme.get(name) ?? base.get(name);
  assert.ok(value !== undefined, `${name} is not defined`);
  return value.replace(/var\((--[\w-]+)(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (_, inner, fallback) => (fallback !== undefined && !theme.has(inner) && !base.has(inner) ? fallback : resolveToken(inner, theme, base, new Set([...seen, name]))));
}
