import { peFixture } from './pe.fixture.ts';

export const AUTHOR_DOT_SEGMENT_ALIASES = [
  'Q:/Publisher/../Author Workspace/private/source.cpp',
  'Q:\\Publisher\\..\\Author Workspace\\private\\source.cpp',
  'Q:/Publisher/./../Author Workspace/private/source.cpp',
  'Q:/Publisher/../Author Workspace/./private/../private/source.cpp',
  'file:///Q:/Publisher/%2e%2e/Author%20Workspace/private/source.cpp',
  'file:///Q:/Publisher/..%2fAuthor%20Workspace/private/source.cpp',
  '\\\\?\\Q:\\Publisher\\..\\Author Workspace\\private\\source.cpp',
  'Q:\\\\Publisher\\\\..\\\\Author Workspace\\\\private\\\\source.cpp',
];
export const AUTHOR_PATH_ENCODINGS = [
  { encoding: 'latin1', offset: 3001 },
  { encoding: 'utf16le', offset: 3000 },
  { encoding: 'utf16le', offset: 3001 },
] as const;
export function authorAliasPE(text: string, encoding: BufferEncoding, offset: number) {
  const data = peFixture(['kernel32.dll']);
  // Retain a normal supplier path too: encoded spellings need not be candidates in the legacy detector.
  Buffer.from(text + '\0R:/publisher/build/source.cpp\0', encoding).copy(data, offset);
  return data;
}
