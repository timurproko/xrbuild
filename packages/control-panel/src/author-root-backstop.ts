// An independent deny filter over raw bytes. This never parses a candidate path or grants relief.
// Trusted roots supply literal fingerprints; ambiguous hits deliberately fail closed.
// Build configurations and output folders (Release, x64, dist) are generic too: vendor binaries name them everywhere.
const GENERIC_COMPONENT = /^(?:bin|lib|lib64|include|src|source|third_party|dependencies|plugins?|runtime|workspace|cache|builds?|tests?|inputs?|tmp|temp|users?|home|projects?|release|debug|relwithdebinfo|minsizerel|x64|x86|win32|win64|obj|out|output|dist)$/i;
export interface AuthorRootBackstop { readonly overlap: number; test(bytes: Buffer): boolean }
const cache = new Map<string, AuthorRootBackstop>();
const hex = (byte: number) => `\\x${byte.toString(16).padStart(2, '0')}`;
const literal = (bytes: Buffer) => [...bytes].map(hex).join('');
const alternatives = (values: string[]) => { const unique = [...new Set(values)]; return unique.length === 1 ? unique[0] : `(?:${unique.join('|')})`; };
const cases = (value: string) => [...new Set([value, value.toLowerCase(), value.toUpperCase()])];
function percentByte(byte: number, encoding: 'utf8' | 'utf16le') {
  return [...`%${byte.toString(16).padStart(2, '0')}`].map(char => alternatives(cases(char).map(v => literal(Buffer.from(v, encoding))))).join('');
}
function bytePattern(bytes: Buffer) { return [...bytes].map(byte => alternatives([hex(byte), percentByte(byte, 'utf8')])).join(''); }
function compileNeedle(needle: string, mode: 'utf8' | 'utf16le' | 'uri16') {
  let pattern = '', maximum = 0;
  for (const char of needle) {
    const values = char === '/' ? ['/', '\\'] : cases(char);
    const choices = values.map(value => mode === 'uri16'
      ? alternatives([literal(Buffer.from(value, 'utf16le')), [...Buffer.from(value, 'utf8')].map(b => percentByte(b, 'utf16le')).join('')])
      : bytePattern(Buffer.from(value, mode)));
    pattern += alternatives(choices) + (char === '/' ? '{1,2}' : '');
    const length = Math.max(...values.map(v => mode === 'uri16' ? Math.max(Buffer.byteLength(v, 'utf16le'), Buffer.byteLength(v, 'utf8') * 6) : Buffer.byteLength(v, mode) * 3));
    maximum += length * (char === '/' ? 2 : 1);
  }
  return { regex: new RegExp(pattern), maximum };
}

/** Full root, trailing pair, and nearest distinctive trailing component (not generic 'bin', etc.). */
export function authorRootFingerprints(roots: readonly string[]): readonly string[] {
  const needles = new Set<string>();
  for (const root of roots) {
    const full = root.replace(/\\/g, '/').replace(/\/+$/, '');
    if (!full) throw new Error('Supplier reviews require a distinctive protected author root');
    needles.add(full);
    const parts = full.split('/').filter(p => p && !/^[a-z]:$/i.test(p));
    if (parts.length > 1) needles.add(parts.slice(-2).join('/'));
    const distinctive = [...parts].reverse().find(p => !GENERIC_COMPONENT.test(p));
    if (distinctive) needles.add(distinctive);
  }
  if (needles.size > 4096 || [...needles].reduce((n, v) => n + Buffer.byteLength(v), 0) > 262144) throw new Error('Oversized protected author-root fingerprints');
  return [...needles];
}
export function authorRootBackstop(roots: readonly string[]): AuthorRootBackstop {
  const needles = authorRootFingerprints(roots), key = JSON.stringify(needles);
  const found = cache.get(key); if (found) return found;
  const matchers = needles.flatMap(needle => ['utf8', 'utf16le', 'uri16'].map(mode => compileNeedle(needle, mode as 'utf8' | 'utf16le' | 'uri16')));
  const result: AuthorRootBackstop = Object.freeze({
    overlap: Math.max(0, ...matchers.map(m => m.maximum)) + 2,
    test(bytes: Buffer) {
      // A one-to-one byte view, not Unicode/path decoding. UTF-16 patterns match at either alignment.
      const raw = bytes.toString('latin1');
      return matchers.some(m => m.regex.test(raw));
    },
  });
  // Bounded compilation cache only; never a file/hash/provenance allowlist.
  if (cache.size >= 16) cache.delete(cache.keys().next().value!);
  cache.set(key, result);
  return result;
}
