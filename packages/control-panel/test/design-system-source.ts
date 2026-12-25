import { readFileSync, readdirSync } from 'node:fs';

const ui = new URL('../ui/design-system/', import.meta.url);

/**
 * The design system's behavior script as source: the entry file and the enhancers it re-exports, which hold its code.
 * Tests that read what the script does read this, not the entry file alone.
 */
export const designSystemSource = () => [
  readFileSync(new URL('design-system.js', ui), 'utf8'),
  ...readdirSync(new URL('enhancers/', ui)).filter(name => name.endsWith('.js')).sort().map(name => readFileSync(new URL(`enhancers/${name}`, ui), 'utf8')),
].join('\n').replace(/\r\n/g, '\n');
