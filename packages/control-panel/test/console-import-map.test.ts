import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// Intent: the status bar, console drawer and rebuild dialog are drawn by React on every panel page that loads them,
// and a browser page can import React only through its import map (XR2-27 part console).
const ui = path.resolve(import.meta.dirname, '../ui');
const REACT_IMPORTS = ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'];

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'debug-background' || entry.name === 'node_modules' ? [] : pages(file);
    return entry.name.endsWith('.html') ? [file] : [];
  });
}

/** Whether `file`'s static imports lead to console-views.js (served paths resolve against the ui folder). */
function reachesConsoleViews(file: string, seen = new Set<string>()): boolean {
  if (seen.has(file) || !existsSync(file)) return false;
  seen.add(file);
  if (path.basename(file) === 'console-views.js') return true;
  if (!/\.(?:js|mjs|ts|tsx)$/.test(file)) return false;
  const text = readFileSync(file, 'utf8');
  const specifiers = [...text.matchAll(/^\s*(?:import|export)\b[^'"\n]*?(?:from\s*)?['"]([^'"]+)['"]/gm)].map(match => match[1]!);
  return specifiers.some(spec => (spec.startsWith('.') || spec.startsWith('/')) && reachesConsoleViews(spec.startsWith('/') ? path.join(ui, spec) : path.resolve(path.dirname(file), spec), seen));
}

test('every page that can draw the status bar, console or rebuild dialog maps React', () => {
  const drawing = pages(ui).filter(page => {
    const html = readFileSync(page, 'utf8');
    return [...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g)].some(match => {
      const src = match[1]!;
      return !/^https?:/.test(src) && reachesConsoleViews(src.startsWith('/') ? path.join(ui, src) : path.resolve(path.dirname(page), src));
    });
  });
  assert.ok(drawing.length >= 7, `expected the panel's pages to reach the console views, found ${drawing.length}`);
  for (const page of drawing) {
    const html = readFileSync(page, 'utf8');
    const map = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    assert.ok(map, `${path.relative(ui, page)} loads the console views and has no import map`);
    const imports = JSON.parse(map[1]!).imports as Record<string, string>;
    for (const name of REACT_IMPORTS) assert.ok(imports[name], `${path.relative(ui, page)} maps ${name}`);
  }
});
