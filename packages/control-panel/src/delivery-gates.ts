import fs from 'node:fs/promises';
import path from 'node:path';
import { digest, plainPath } from './package-content.ts';
import { peImports, systemLibrary } from './pe-imports.ts';

export interface DeliveryFinding { path: string; reason: string }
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
function markerText(text: string, relative: string) {
  if (HOST_BRANDING_EXCEPTIONS.includes(relative)) return false;
  if (/^plugins\/[^/]+\/xrb_[a-z0-9_]+\.dll$/i.test(relative)) {
    text = text.replace(/xrb_(?:plugin_query|input_create|display_create|platform_create)\b/g, '');
  }
  return MARKER.test(text);
}
function markerName(relative: string) {
  if (HOST_BRANDING_EXCEPTIONS.includes(relative)) return false;
  // The current host discovers provider binaries by this ABI filename convention.
  const neutral = relative.replace(/^(plugins\/[^/]+\/)xrb_([a-z0-9_]+\.dll)$/i, '$1$2');
  return MARKER.test(neutral);
}
function authorPath(text: string) {
  return /(?:[a-z]:[\\/]|\\\\[^\\\s]+\\|file:\/\/|\/(?:Users|home|mnt|tmp|private\/var|var\/folders)\/)/i.test(text);
}

async function scan(file: string, relative: string) {
  const handle = await fs.open(file, 'r');
  let marker = markerName(relative), author = false, tail = Buffer.alloc(0);
  try {
    for await (const chunk of handle.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024 })) {
      const bytes = Buffer.concat([tail, chunk]);
      const texts = [bytes.toString('latin1'), bytes.toString('utf16le'), bytes.subarray(1).toString('utf16le')];
      marker ||= texts.some(text => markerText(text, relative)); author ||= texts.some(authorPath);
      tail = Buffer.from(bytes.subarray(-4096));
    }
  } finally { await handle.close(); }
  return { marker, author };
}

export async function deliveryFindings(root: string, declared: Readonly<Record<string, string>>): Promise<DeliveryFinding[]> {
  const findings: DeliveryFinding[] = [], actual = new Set<string>();
  const visit = async (directory: string, prefix = '') => {
    await plainPath(directory);
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name, file = path.join(directory, entry.name);
      try {
        await plainPath(file);
        if (entry.isDirectory()) { await visit(file, relative); continue; }
        actual.add(relative);
        if (!Object.hasOwn(declared, relative)) findings.push({ path: relative, reason: 'undeclared file outside the closure' });
        else if (await digest(file) !== declared[relative]) findings.push({ path: relative, reason: 'declared content changed' });
        const leaks = await scan(file, relative);
        if (leaks.marker) findings.push({ path: relative, reason: 'build-tool marker outside reviewed host/ABI exceptions' });
        if (leaks.author) findings.push({ path: relative, reason: 'absolute author path' });
        if (relative.startsWith('plugins/') && /\.dll$/i.test(relative)) {
          try {
            for (const name of peImports(await fs.readFile(file))) {
              const candidates = [`${path.posix.dirname(relative)}/${name}`, `runtime/${name}`].map(file => file.toLowerCase());
              if (!systemLibrary(name) && !Object.keys(declared).some(file => candidates.includes(file.toLowerCase()))) findings.push({ path: relative, reason: `unresolved library import ${name} (own folder, runtime or operating system required)` });
            }
          } catch (error) { findings.push({ path: relative, reason: (error as Error).message }); }
        }
      } catch (error) { findings.push({ path: relative, reason: (error as Error).message }); }
    }
  };
  await visit(root);
  for (const file of Object.keys(declared)) if (!actual.has(file)) findings.push({ path: file, reason: 'missing declared file' });
  return findings;
}
export async function verifyDelivery(root: string, declared: Readonly<Record<string, string>>) {
  const findings = await deliveryFindings(root, declared);
  if (findings.length) throw new DeliveryGateError(findings);
}
