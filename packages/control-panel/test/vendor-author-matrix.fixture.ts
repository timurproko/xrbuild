import { peFixture } from './pe.fixture.ts';

// Exhaust the printable ASCII punctuation/space permitted inside a Windows directory component.
// Each is embedded between letters so '.' and space are not illegal terminal characters.
export const WINDOWS_DIRECTORY_PUNCTUATION = Array.from({ length: 95 }, (_, n) => String.fromCharCode(n + 32))
  .filter(char => !/[a-z0-9]/i.test(char) && !'<>:"/\\|?*'.includes(char));
const traversals = [
  ['..', 'Author Workspace', 'private', 'source.cpp'],
  ['child', '..', '..', 'Author Workspace', 'private', 'source.cpp'],
  ['.', '..', 'Author Workspace', '.', 'private', 'source.cpp'],
  ['.', 'child', '.', '..', '.', '..', 'Author Workspace', '.', 'private', '..', 'private', 'source.cpp'],
];
const formats = [
  { name: 'ASCII', encoding: 'utf8', offset: 3001, uri: false },
  { name: 'UTF16-even', encoding: 'utf16le', offset: 3000, uri: false },
  { name: 'UTF16-odd', encoding: 'utf16le', offset: 3001, uri: false },
  { name: 'percent-ASCII', encoding: 'utf8', offset: 3001, uri: true },
  { name: 'percent-UTF16-even', encoding: 'utf16le', offset: 3000, uri: true },
  { name: 'percent-UTF16-odd', encoding: 'utf16le', offset: 3001, uri: true },
] as const;
export const AUTHOR_MATRIX_SIZE = WINDOWS_DIRECTORY_PUNCTUATION.length * 3 * traversals.length * formats.length;
export function percentBytes(value: string) { return [...Buffer.from(value, 'utf8')].map((b, n) => `%${b.toString(16).padStart(2, '0')[n % 2 ? 'toUpperCase' : 'toLowerCase']()}`).join(''); }
export function* authorPathMatrix() {
  for (const punctuation of WINDOWS_DIRECTORY_PUNCTUATION) for (const separator of ['slash', 'backslash', 'mixed']) for (const traversal of traversals) {
    const parts = ['Q:', `Publisher${punctuation}build`, ...traversal];
    const candidate = parts.map((p, n) => n ? (separator === 'slash' || separator === 'mixed' && n % 2 ? '/' : '\\') + p : p).join('');
    for (const format of formats) {
      const text = format.uri ? `file:///${percentBytes(candidate)}` : candidate;
      const bytes = peFixture(['kernel32.dll']);
      const payload = Buffer.from(text + '\0R:/publisher/build/source.cpp\0', format.encoding);
      if (payload.length + format.offset > bytes.length) throw new Error('Matrix fixture would truncate a candidate');
      payload.copy(bytes, format.offset);
      yield { label: `${JSON.stringify(punctuation)} ${separator} ${traversal.join('/')} ${format.name}`, text, bytes };
    }
  }
}
