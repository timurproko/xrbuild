import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { containsProtectedAuthorPath, type UpstreamPathFinding } from './vendor-path-reviews.ts';
import { authorRootBackstop } from './author-root-backstop.ts';
import { radiancePixels } from './radiance-pixels.ts';

/** The build tool's name as it must never appear in anything a package ships. */
export const MARKER = /(?:xr[ -]?build|@xr-build|xrb[-_])/i;
// The short name on its own, which MARKER's joined forms miss: a "xrb" key, a .xrb member, an XrbHost type, an
// XrbOrtWrapperConfigure export. Text must hold it as a string, member or key, or as the first word of a camel-case
// name, because minified code can call a local variable xrb by chance. A binary must hold it in a NUL-terminated
// string, as that whole string or a camel-case word of one, because three letters occur by chance in the compressed
// bytes of large vendor libraries: across 8 GB of the GPU, inference, depth camera and browser engine libraries packages
// carry, this marks no file the joined forms do not, where the word alone matches 256 times.
const TEXT_NAME = /(?<=["'`.])xrb(?![\w$])|(?<![\w$])xrb(?=["'`])|(?<=[{,])xrb(?=:)/i;
const TEXT_TYPE = /(?<![\w$+/])[Xx]rb(?=[A-Z][a-z]{2})/;
const BINARY_NAME = /(?<=\0)xrb(?=\0)|["'`]xrb["'`]|(?<=\0)[\x20-\x7e]{0,4096}?(?:(?<![A-Za-z])xrb|Xrb)(?=[A-Z][a-z])[\x20-\x7e]*(?=\0)/;
const PATH_NAME = /(?<![A-Za-z0-9])xrb(?![A-Za-z0-9])/i;
/** Whether a staged path names the build tool. */
export function namesBuildTool(relative: string): boolean {
  return MARKER.test(relative) || PATH_NAME.test(relative) || TEXT_TYPE.test(relative);
}
/** Whether decoded file content names the build tool; `binary` content counts only names inside strings. */
export function holdsBuildToolName(text: string, binary: boolean): boolean {
  if (MARKER.test(text)) return true;
  if (!/xrb/i.test(text)) return false;
  return binary ? BINARY_NAME.test(text) : TEXT_NAME.test(text) || TEXT_TYPE.test(text);
}
// The host image and plugin DLLs have no branding exception: Build and source export apply the same marker rule.
export const HOST_IMAGE = 'runtime/app-host.exe';

/** Preserve positions while normalizing prefixes already recognized by the legacy gate. */
function decodedPaths(text: string) {
  return text.replace(/\\\\\?\\UNC\\/gi, value => ' '.repeat(value.length - 2) + '\\\\')
    .replace(/\\\\\?\\(?=[a-z]:\\)/gi, value => ' '.repeat(value.length))
    .replace(/file:\/\/\/(?=[a-z]:[\\/])/gi, value => ' '.repeat(value.length))
    .replace(/file:\/\/(?=\/(?:Users|home|mnt|tmp|private\/var|var\/folders)\/)/gi, value => ' '.repeat(value.length));
}
type PathCandidate = { index: number; value: string; stringEvidence: boolean };
function pathCandidates(text: string, binary: boolean): PathCandidate[] {
  const strings = binary ? text.matchAll(/[\x20-\x7e]{8,}/g) : [{ 0: text, index: 0 }];
  const found: PathCandidate[] = [];
  for (const string of strings) {
    const decoded = decodedPaths(string[0]);
    for (const match of decoded.matchAll(/(?<![a-z0-9_:/\\])(?:[a-z]:[\\/]|\\\\[a-z0-9][a-z0-9_.-]{0,254}\\|\/(?:Users|home|mnt|tmp|private\/var|var\/folders)\/)/gi)) {
      const body = decoded.slice(match.index + match[0].length, match.index + match[0].length + 1024).match(/^[a-z0-9_\\/ .~@+$-]{1,1024}/i)?.[0]?.trimEnd();
      const candidate = match[0] + (body ?? '');
      if (binary && match[0].startsWith('/') && !body?.includes('/')) continue;
      if (!body || (binary && candidate.length < 12) || /[. ]$/.test(candidate)) continue;
      // A bare UNC host/share can occur by chance inside printable pixel bytes. In binaries, require
      // a string/token boundary or an actual path below the share. Keep v1 review occurrences intact.
      const before = decoded[match.index - 1];
      // Generated regex character classes can look like UNC paths; retain their v1 inventory entries.
      const unicodeClass = !binary && /[-\[]/.test(before) && decoded[match.index + candidate.length] === ']' &&
        /^(?:\\\\u[0-9a-f]{4}|\\\\-|[.0-9-])+$/i.test(candidate) && (candidate.match(/\\\\u[0-9a-f]{4}/gi)?.length ?? 0) >= 3;
      const stringEvidence = !unicodeClass && (!binary || !match[0].startsWith('\\\\') || match.index === 0 ||
        /[ "'=:([{<,;|]/.test(before) || (before === '`' && decoded[match.index + candidate.length] === '`') ||
        /^[^\\/]+[\\/][^\\/]/.test(body));
      found.push({ index: (string.index ?? 0) + match.index, value: candidate, stringEvidence });
    }
  }
  return found;
}
function utf16Text(bytes: Buffer, start: number): string {
  const view = bytes.subarray(start);
  // Windows Node can corrupt the heap when decoding an unaligned UTF-16 view.
  return (view.byteOffset % 2 ? Buffer.from(view) : view).toString('utf16le');
}

/** Same path recognizer for a structurally restricted config scan view. */
export function containsDeliveryPath(text: string): boolean { return pathCandidates(text, false).length > 0; }
/** One credential-format match as a detailed scan records it: where it stands and the SHA-256 of its matched text. */
export interface CredentialMatch { offset: number; encoding: 'latin1' | 'utf16le'; sha256: string }
const SENSITIVE_CONTENT = /-----BEGIN (?:[A-Z0-9 ]*PRIVATE KEY|OPENSSH PRIVATE KEY)-----|\bAKIA[0-9A-Z]{16}\b|\b(?:password|client_secret|api[_-]?key|access[_-]?token)["']?\s*[:=]\s*["']?[a-z0-9_+\/.=-]{8,}/i;
const SENSITIVE_EACH = new RegExp(SENSITIVE_CONTENT.source, 'gi');
const MAX_CREDENTIAL_MATCHES = 64;

/**
 * Review format v1: exact bounded candidates, offsets and encodings; do not silently change its semantics.
 * `_strict` is kept for existing callers: every marker scan is strict, with no host or plugin exception.
 */
/**
 * What a hash-pinned vendor file is excused from; the caller pins the exact bytes. `marker`: the product-name marker
 * is not searched in the content (the file name is still checked). `pathInventory`: no per-string author-path inventory,
 * which is quadratic on very large binaries; protected author roots are still searched byte-wise by the backstop.
 */
export interface PinnedVendorScan { marker?: boolean; pathInventory?: boolean }
/** `range` scans one stored member of an archive as the file it stands for; offsets are relative to its start. */
export async function scanDeliveryFile(file: string, relative: string, _strict = true, signal?: AbortSignal,detailed = false, protectedRoots: readonly string[] = [], range?: { offset: number; size: number }, pinned?: PinnedVendorScan) {
  const backstop = detailed || pinned ? authorRootBackstop(protectedRoots) : undefined;
  const handle = await fs.open(file, 'r');
  let marker = namesBuildTool(relative), author = false, sensitive = false, protectedAuthor = false, protectedAuthorBytes = false;
  const carry = Math.max(16384, backstop?.overlap ?? 0);
  let tail = Buffer.alloc(0), total = 0, processed = 0;
  const paths = new Map<string, UpstreamPathFinding>();
  const credentials = new Map<string, CredentialMatch>();
  let credentialsOverflow = false;
  const binary = !/\.(?:html?|[cm]?js|jsx|tsx?|css|json|ya?ml|map|txt|md|xml|svg|webmanifest|cmd|sh)$/i.test(relative);
  let pixels: Awaited<ReturnType<typeof radiancePixels>> = null;
  const texts = (bytes: Buffer) => [
    { text: bytes.toString('latin1'), width: 1, start: 0 },
    { text: utf16Text(bytes, 0), width: 2, start: 0 },
    { text: utf16Text(bytes, 1), width: 2, start: 1 },
  ];
  const inspect = (bytes: Buffer, base: number, end: number) => {
    protectedAuthorBytes ||= backstop?.test(bytes) ?? false;
    protectedAuthor ||= protectedAuthorBytes;
    // Only the ordinary author verdict uses raster structure. Branding, protected bytes, credentials and exact v1
    // findings still inspect the whole file. Bound each metadata scan so pixel framing cannot affect its verdict.
    if (pixels && !author && pixels.end < base + bytes.length) {
      const start = Math.max(pixels.end, base);
      author = texts(bytes.subarray(start - base)).some(({ text, width, start: alignment }) =>
        pathCandidates(text, true).some(candidate => {
          const offset = start + alignment + candidate.index * width;
          return offset >= processed && offset < end && candidate.stringEvidence;
        }));
    }
    for (const { text, width, start } of texts(bytes)) {
      if (!pinned?.marker) marker ||= holdsBuildToolName(text, binary);
      if (detailed || pinned) {
        sensitive ||= SENSITIVE_CONTENT.test(text);
        // Each match is kept by where it stands and the digest of its own text, so a reviewer can admit a known literal without admitting the class.
        for (const match of text.matchAll(SENSITIVE_EACH)) {
          const offset = base + start + match.index * width;
          if (offset < processed || offset >= end) continue;
          const encoding = width === 1 ? 'latin1' : 'utf16le';
          // A reviewed file lists every match; a file with more than the cap cannot match a record, so it fails closed instead of growing the list.
          if (credentials.size >= MAX_CREDENTIAL_MATCHES) { credentialsOverflow = true; continue; }
          credentials.set(JSON.stringify([offset, encoding]), { offset, encoding, sha256: createHash('sha256').update(match[0]).digest('hex') });
        }
      }
      if (detailed && !pinned?.pathInventory) protectedAuthor ||= containsProtectedAuthorPath(text, protectedRoots);
      if (!detailed && (author || pixels)) continue;
      for (const candidate of pathCandidates(text, binary)) {
        const offset = base + start + candidate.index * width;
        // Commit each verdict only where the scan can see the full local string context.
        if (offset < processed || offset >= end) continue;
        if (!pixels) author ||= candidate.stringEvidence;
        if (!detailed) { if (author) break; continue; }
        const finding: UpstreamPathFinding = { offset, encoding: width === 1 ? 'latin1' : 'utf16le', value: candidate.value };
        paths.set(JSON.stringify([offset, finding.encoding, finding.value]), finding);
        if (paths.size > 65536) throw new Error('Too many upstream path findings');
      }
    }
  };
  try {
    if (/\.hdr$/i.test(relative)) {
      pixels = await radiancePixels(handle, range?.offset ?? 0, range?.size ?? (await handle.stat()).size, signal);
      if (pixels) author = containsDeliveryPath(pixels.header);
    }
    const stream = range ? (range.size ? handle.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024, start: range.offset, end: range.offset + range.size - 1 }) : []) : handle.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024 });
    for await (const chunk of stream) {
      signal?.throwIfAborted();
      const bytes = Buffer.concat([tail, chunk]), base = total - tail.length;
      total += chunk.length;
      const end = Math.max(processed, total - 8192);
      inspect(bytes, base, end); processed = end;
      tail = Buffer.from(bytes.subarray(-carry));
    }
    if (detailed || !author) inspect(tail, total - tail.length, Infinity);
    signal?.throwIfAborted();
  } finally { await handle.close(); }
  return { marker, author, sensitive, credentialsOverflow, credentials: [...credentials.values()].sort((a, b) => a.offset - b.offset || a.encoding.localeCompare(b.encoding)), protectedAuthor, protectedAuthorBytes, paths: [...paths.values()].sort((a, b) => a.offset - b.offset || a.encoding.localeCompare(b.encoding)) };
}
