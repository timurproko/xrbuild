// One source-payload policy and one copy plan, shared by entry auditing and materialization.
import path from 'node:path';
import { privateSigningPath } from './private-signing-path.ts';
import { isCoreCopyBackup } from './core-copy-backup.ts';

const INVALID_FILE = /[\\/:*?"<>|\x00-\x1f]/g;
/**
 * The app's file name in a source export (its archive and launchers): the Desktop package's title rule, narrowed to
 * the portable names an export may hold. Spaces are kept; the launchers quote their paths.
 */
export function sourceAppName(title: string): string {
  const name = title.replace(INVALID_FILE, '-').replace(/[^a-zA-Z0-9_@ .+-]/g, '-').replace(/^[^a-zA-Z0-9_@]+/, '')
    .slice(0, 80).replace(/[. ]+$/g, '').trim() || 'app';
  return /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name) ? `app-${name}` : name;
}
/** The launchers a source export writes at its root; start.mjs is the shared helper they call. */
export const sourceLaunchers = (name: string) => ({ cmd: `${name}.cmd`, sh: `${name}.sh`, helper: 'start.mjs' });

// `.artifacts` is agent and tool scratch (browser profiles, proofs, logs) that can be rewritten while an export copies.
const OMIT = new Set(['.git', '.gitmodules', '.hg', '.svn', '.xrbuild', '.xrb', '.artifacts', 'node_modules', '.ds_store', 'thumbs.db', 'desktop.ini', '.cache', '.vite', '.parcel-cache', '.turbo', '.pytest_cache', '__pycache__', 'coverage', 'recordings', 'screenshots', 'logs', '.ssh', '.aws', '.azure', '.kube', '.gnupg', '.npmrc', '.pnpmfile.cjs', 'pnpmfile.cjs']);
export function sourcePayloadPath(relative: string): boolean {
  return !privateSigningPath(relative) && !relative.split('/').some(segment => OMIT.has(segment.toLowerCase()) || isCoreCopyBackup(segment) || /^\.env(?:\.|$)/i.test(segment)
    || /^(?:secrets?|credentials?|id_rsa|id_ed25519)(?:\.|$)/i.test(segment)
    || /\.(?:pem|key|pfx|p12|jks|keystore|log)$/i.test(segment))
    // Tests and vendored packages' READMEs are not needed to run or rebuild the app; leaving them out keeps the
    // delivered source free of build-tool references without any branding exception.
    && !relative.split('/').some(segment => /^(?:tests?|__tests__)$/i.test(segment))
    && !/\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(relative);
}
interface PackageInput {
  from: string;
  to: string;
  inventory: { files: string[]; hashes: Record<string, string> };
}
export interface SourceCopy { source: string; relative: string; hash: string }
export function planSourcePayload(packages: PackageInput[], name = 'app') {
  const generatedPackages = new Map(packages.map(item => [item.to === '.' ? 'package.json' : `${item.to}/package.json`, path.join(item.from, 'package.json')]));
  const launchers = sourceLaunchers(name);
  const generatedRoot = ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'README.md', launchers.cmd, launchers.sh, launchers.helper];
  const reserved = new Set(Object.values(launchers).map(file => file.toLowerCase()));
  const copies = new Map<string, SourceCopy>();
  for (const item of packages) for (const name of item.inventory.files) {
    if (name === 'package.json' || item.to === '.' && ['pnpm-lock.yaml', 'pnpm-workspace.yaml'].includes(name)) continue;
    // A bundled dependency's README describes that package, not the app; it is not needed to run or rebuild it.
    if (item.to !== '.' && /^README(?:\.[a-z]+)?$/i.test(name)) continue;
    if (item.to === '.' && (/^(?:native)(?:\/|$)|^config\.json$/i.test(name) || reserved.has(name.toLowerCase()))) throw new Error(`${name}: reserved export destination`);
    const relative = item.to === '.' ? name === 'README.md' ? 'README.app.md' : name : `${item.to}/${name}`;
    const source = path.join(item.from, name), metadataSource = generatedPackages.get(relative);
    // A selected nested package can occur at its original path and its canonical vendor path.
    // Use canonical generated metadata only when it belongs to that exact source package.
    if (metadataSource) {
      if (path.resolve(metadataSource) !== path.resolve(source)) throw new Error(`${relative}: source collides with generated dependency metadata`);
      continue;
    }
    const previous = copies.get(relative);
    if (previous && path.resolve(previous.source) !== path.resolve(source)) throw new Error(`${relative}: source payload destination collision`);
    copies.set(relative, { source, relative, hash: item.inventory.hashes[name] });
  }
  return { copies: [...copies.values()], paths: [...new Set([...copies.keys(), ...generatedPackages.keys(), ...generatedRoot])] };
}
export function packagePayloadPaths(paths: string[], destination: string): string[] {
  return destination === '.' ? paths : paths.filter(file => file.startsWith(`${destination}/`)).map(file => file.slice(destination.length + 1));
}
