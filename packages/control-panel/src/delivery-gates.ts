import fs from 'node:fs/promises';
import path from 'node:path';
import { digest, plainPath } from './package-content.ts';
import { peImports, systemLibrary } from './pe-imports.ts';

export interface DeliveryFinding { path: string; reason: string; severity?: 'warning' }
export class DeliveryGateError extends Error {
  readonly findings: DeliveryFinding[];
  constructor(findings: DeliveryFinding[]) {
    super(findings.map(f => `${f.path}: ${f.reason}`).join('\n'));
    this.name = 'DeliveryGateError'; this.findings = findings;
  }
}
const MARKER = /(?:xr[ -]?build|@xr-build|xrb[-_])/i;
// Temporary, reviewed branding exception: only the host image, never app/dependency files.
// Author paths are NOT excepted. Plugin ABI symbols and DLL names are narrowly retained until runtime migration.
export const HOST_BRANDING_EXCEPTIONS = Object.freeze(['runtime/xrb-host.exe']);
// The pinned public CEF 151 archive ships upstream build paths and platform filesystem constants.
// Only these exact bytes are reviewed; replacement DLLs still receive the full author-path check.
export const REVIEWED_RUNTIME_PATH_HASHES: Readonly<Record<string, string>> = Object.freeze({
  'runtime/libcef.dll': '5f2ffb8f622bfb50caeb565d0e3ce205a4a64af95a8e3e4d34bf71f94d2650bf',
  'runtime/dxil.dll': '0850398076e9e30cd9ac28fc7d56a7d350ea755b0f3b6b2fc8f35a930888c845',
});
function markerText(text: string, relative: string) {
  if (HOST_BRANDING_EXCEPTIONS.includes(relative)) return false;
  if (/^plugins\/[^/]+\/xrb_[a-z0-9_]+\.dll$/i.test(relative)) {
    // PE export directories store the module's own DLL name as well as ABI exports.
    const moduleName = path.posix.basename(relative).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`(?<![a-z0-9_])${moduleName}(?![a-z0-9_.])`, 'gi'), '')
      .replace(/xrb_(?:plugin_query|input_create|display_create|platform_create)\b/g, '');
  }
  return MARKER.test(text);
}
function markerName(relative: string) {
  if (HOST_BRANDING_EXCEPTIONS.includes(relative)) return false;
  // The current host discovers provider binaries by this ABI filename convention.
  const neutral = relative.replace(/^(plugins\/[^/]+\/)xrb_([a-z0-9_]+\.dll)$/i, '$1$2');
  return MARKER.test(neutral);
}
function authorPath(text: string, binary: boolean) {
  // Protocol identifiers and accidental three-byte drive prefixes are not author paths.
  // Binary candidates must occur in printable strings and contain a substantive path.
  const strings = binary ? text.match(/[\x20-\x7e]{8,}/g) ?? [] : [text];
  for (const value of strings) {
    const decoded = value.replace(/\\\\\?\\UNC\\/gi, '\\\\').replace(/\\\\\?\\(?=[a-z]:\\)/gi, '')
      .replace(/file:\/\/\/(?=[a-z]:[\\/])/gi, '').replace(/file:\/\/(?=\/(?:Users|home|mnt|tmp|private\/var|var\/folders)\/)/gi, '');
    const prefixes = decoded.matchAll(/(?<![a-z0-9_:/\\])(?:[a-z]:[\\/]|\\\\[a-z0-9][a-z0-9_.-]{0,254}\\|\/(?:Users|home|mnt|tmp|private\/var|var\/folders)\/)/gi);
    for (const match of prefixes) {
      // Bound the candidate and avoid nested path repetitions on large binary/resource strings.
      const body = decoded.slice(match.index + match[0].length, match.index + match[0].length + 1024).match(/^[a-z0-9_\\/ .~@+$-]{1,1024}/i)?.[0]?.trimEnd();
      const candidate = match[0] + (body ?? '');
      if (binary && match[0].startsWith('/') && !body?.includes('/')) continue;
      if (body && (!binary || candidate.length >= 12) && !/[. ]$/.test(candidate)) return true;
    }
  }
  return false;
}

async function scan(file: string, relative: string, hash: string, strict = false, signal?: AbortSignal) {
  const handle = await fs.open(file, 'r');
  let marker = strict ? MARKER.test(relative) : markerName(relative), author = false, tail = Buffer.alloc(0);
  const binary = !/\.(?:html?|[cm]?js|jsx|tsx?|css|json|ya?ml|map|txt|md|xml|svg|webmanifest|cmd|sh)$/i.test(relative);
  try {
    for await (const chunk of handle.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024 })) {
      signal?.throwIfAborted();
      const bytes = Buffer.concat([tail, chunk]);
      // Copy odd-offset UTF-16 bytes before decoding: some Windows Node versions corrupt
      // the heap when a large resource buffer is decoded from an unaligned address.
      const texts = [bytes.toString('latin1'), bytes.toString('utf16le'), Buffer.from(bytes.subarray(1)).toString('utf16le')];
      marker ||= texts.some(text => strict ? MARKER.test(text) : markerText(text, relative)); author ||= REVIEWED_RUNTIME_PATH_HASHES[relative.replace(/^native\//, 'runtime/')] !== hash && texts.some(text => authorPath(text, binary));
      tail = Buffer.from(bytes.subarray(-4096));
    }
  } finally { await handle.close(); }
  return { marker, author };
}

export async function deliveryFindings(root: string, declared: Readonly<Record<string, string>>, profile: 'package' | 'source' = 'package', signal?: AbortSignal): Promise<DeliveryFinding[]> {
  const findings: DeliveryFinding[] = [], actual = new Set<string>();
  const visit = async (directory: string, prefix = '') => {
    await plainPath(directory);
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      signal?.throwIfAborted();
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name, file = path.join(directory, entry.name);
      try {
        await plainPath(file);
        if (entry.isDirectory()) { await visit(file, relative); continue; }
        actual.add(relative);
        const hash = await digest(file, signal);
        if (!Object.hasOwn(declared, relative)) findings.push({ path: relative, reason: 'undeclared file outside the closure' });
        else if (hash !== declared[relative]) findings.push({ path: relative, reason: 'declared content changed' });
        const leaks = await scan(file, relative, hash, profile === 'source', signal);
        if (leaks.marker) findings.push({ path: relative, reason: profile === 'source' ? 'build-tool marker (source exports have no branding exceptions)' : 'build-tool marker outside reviewed host/ABI exceptions' });
        if (leaks.author) findings.push({ path: relative, reason: 'absolute author path' });
        if (/^(?:native\/)?plugins\//.test(relative) && /\.dll$/i.test(relative)) {
          try {
            for (const name of peImports(await fs.readFile(file))) {
              const candidates = [`${path.posix.dirname(relative)}/${name}`, `${profile === 'source' ? 'native' : 'runtime'}/${name}`].map(file => file.toLowerCase());
              if (!systemLibrary(name) && !Object.keys(declared).some(file => candidates.includes(file.toLowerCase()))) findings.push({ path: relative, reason: `unresolved library import ${name} (own folder, runtime or operating system required)` });
            }
          } catch (error) { findings.push({ path: relative, reason: (error as Error).message }); }
        }
      } catch (error) { signal?.throwIfAborted(); findings.push({ path: relative, reason: (error as Error).message }); }
    }
  };
  await visit(root);
  for (const file of Object.keys(declared)) if (!actual.has(file)) findings.push({ path: file, reason: 'missing declared file' });
  return findings;
}
export async function verifyDelivery(root: string, declared: Readonly<Record<string, string>>, log: (message: string) => void = () => {}, profile: 'package' | 'source' = 'package', signal?: AbortSignal) {
  const findings = await deliveryFindings(root, declared, profile, signal);
  if (findings.length) throw new DeliveryGateError(findings);
}
