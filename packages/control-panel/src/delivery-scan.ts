import fs from 'node:fs/promises';
import path from 'node:path';
import { containsProtectedAuthorPath, type UpstreamPathFinding } from './vendor-path-reviews.ts';
import { authorRootBackstop } from './author-root-backstop.ts';

/** The build tool's name as it must never appear in anything a package ships. */
export const MARKER = /(?:xr[ -]?build|@xr-build|xrb[-_])/i;
// The host image has no branding exception. It keeps only these exact, reviewed names so that plugins and apps built
// before the neutral names still work; the follow-up that removes the deprecated plugin names removes them too.
export const HOST_IMAGE = 'runtime/app-host.exe';
const DEPRECATED_ABI = /xrb_(?:plugin_query|input_create|display_create|platform_create)\b/g;
const HOST_COMPATIBILITY = /\\xrb_\*\.dll|\\xrb-app\.json|__XRB_HOST__|__XRB_HAND_POLICY__|x-xrb-mesh-(?:state|status)\b|\[xrb-icon\] ready|&xrb-icon=/g;
/** A plugin DLL still built with the deprecated xrb_ file name; it passes, and the build reports it. */
export const deprecatedPluginName = (relative: string) => /^plugins\/[^/]+\/xrb_[a-z0-9_]+\.dll$/i.test(relative);
/** Text without the host image's reviewed compatibility names and deprecated ABI exports (source checks use the same list). */
export const withoutReviewedHostNames = (text: string) => text.replace(HOST_COMPATIBILITY, '').replace(DEPRECATED_ABI, '');
function markerText(text: string, relative: string) {
  if (relative === HOST_IMAGE) text = withoutReviewedHostNames(text);
  if (deprecatedPluginName(relative)) {
    const moduleName = path.posix.basename(relative).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`(?<![a-z0-9_])${moduleName}(?![a-z0-9_.])`, 'gi'), '').replace(DEPRECATED_ABI, '');
  }
  return MARKER.test(text);
}
function markerName(relative: string) {
  return MARKER.test(relative.replace(/^(plugins\/[^/]+\/)xrb_([a-z0-9_]+\.dll)$/i, '$1$2'));
}

/** Preserve positions while normalizing prefixes already recognized by the legacy gate. */
function decodedPaths(text: string) {
  return text.replace(/\\\\\?\\UNC\\/gi, value => ' '.repeat(value.length - 2) + '\\\\')
    .replace(/\\\\\?\\(?=[a-z]:\\)/gi, value => ' '.repeat(value.length))
    .replace(/file:\/\/\/(?=[a-z]:[\\/])/gi, value => ' '.repeat(value.length))
    .replace(/file:\/\/(?=\/(?:Users|home|mnt|tmp|private\/var|var\/folders)\/)/gi, value => ' '.repeat(value.length));
}
function pathCandidates(text: string, binary: boolean): { index: number; value: string }[] {
  const strings = binary ? text.matchAll(/[\x20-\x7e]{8,}/g) : [{ 0: text, index: 0 }];
  const found: { index: number; value: string }[] = [];
  for (const string of strings) {
    const decoded = decodedPaths(string[0]);
    for (const match of decoded.matchAll(/(?<![a-z0-9_:/\\])(?:[a-z]:[\\/]|\\\\[a-z0-9][a-z0-9_.-]{0,254}\\|\/(?:Users|home|mnt|tmp|private\/var|var\/folders)\/)/gi)) {
      const body = decoded.slice(match.index + match[0].length, match.index + match[0].length + 1024).match(/^[a-z0-9_\\/ .~@+$-]{1,1024}/i)?.[0]?.trimEnd();
      const candidate = match[0] + (body ?? '');
      if (binary && match[0].startsWith('/') && !body?.includes('/')) continue;
      if (body && (!binary || candidate.length >= 12) && !/[. ]$/.test(candidate)) found.push({ index: (string.index ?? 0) + match.index, value: candidate });
    }
  }
  return found;
}
/** Same path recognizer for a structurally restricted config scan view. */
export function containsDeliveryPath(text: string): boolean { return pathCandidates(text, false).length > 0; }
const SENSITIVE_CONTENT = /-----BEGIN (?:[A-Z0-9 ]*PRIVATE KEY|OPENSSH PRIVATE KEY)-----|\bAKIA[0-9A-Z]{16}\b|\b(?:password|client_secret|api[_-]?key|access[_-]?token)["']?\s*[:=]\s*["']?[a-z0-9_+\/.=-]{8,}/i;

/** Review format v1: exact bounded candidates, offsets and encodings; do not silently change its semantics. */
export async function scanDeliveryFile(file: string, relative: string, strict = false, signal?: AbortSignal, detailed = false, protectedRoots: readonly string[] = []) {
  const backstop = detailed ? authorRootBackstop(protectedRoots) : undefined;
  const handle = await fs.open(file, 'r');
  let marker = strict ? MARKER.test(relative) : markerName(relative), author = false, sensitive = false, protectedAuthor = false, protectedAuthorBytes = false;
  const carry = Math.max(16384, backstop?.overlap ?? 0);
  let tail = Buffer.alloc(0), total = 0, processed = 0;
  const paths = new Map<string, UpstreamPathFinding>();
  const binary = !/\.(?:html?|[cm]?js|jsx|tsx?|css|json|ya?ml|map|txt|md|xml|svg|webmanifest|cmd|sh)$/i.test(relative);
  const inspect = (bytes: Buffer, base: number, end: number) => {
    protectedAuthorBytes ||= backstop?.test(bytes) ?? false;
    protectedAuthor ||= protectedAuthorBytes;
    const texts = [{ text: bytes.toString('latin1'), width: 1, start: 0 }, { text: bytes.toString('utf16le'), width: 2, start: 0 }, { text: Buffer.from(bytes.subarray(1)).toString('utf16le'), width: 2, start: 1 }];
    for (const { text, width, start } of texts) {
      marker ||= strict ? MARKER.test(text) : markerText(text, relative);
      if (detailed) {
        sensitive ||= SENSITIVE_CONTENT.test(text);
        protectedAuthor ||= containsProtectedAuthorPath(text, protectedRoots);
      }
      if (!detailed && author) continue;
      for (const candidate of pathCandidates(text, binary)) {
        author = true;
        if (!detailed) break;
        const offset = base + start + candidate.index * width;
        // Keep enough preceding context and delay the tail to avoid truncated or duplicated candidates.
        if (offset < processed || offset >= end) continue;
        const finding: UpstreamPathFinding = { offset, encoding: width === 1 ? 'latin1' : 'utf16le', value: candidate.value };
        paths.set(JSON.stringify([offset, finding.encoding, finding.value]), finding);
        if (paths.size > 65536) throw new Error('Too many upstream path findings');
      }
    }
  };
  try {
    for await (const chunk of handle.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024 })) {
      signal?.throwIfAborted();
      const bytes = Buffer.concat([tail, chunk]), base = total - tail.length;
      total += chunk.length;
      const end = Math.max(processed, total - 8192);
      inspect(bytes, base, end); processed = end;
      tail = Buffer.from(bytes.subarray(-carry));
    }
    if (detailed) inspect(tail, total - tail.length, Infinity);
    signal?.throwIfAborted();
  } finally { await handle.close(); }
  return { marker, author, sensitive, protectedAuthor, protectedAuthorBytes, paths: [...paths.values()].sort((a, b) => a.offset - b.offset || a.encoding.localeCompare(b.encoding)) };
}
