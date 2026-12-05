import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { PackagerBuildOptions, TargetBuildOptions } from '../../control-panel/src/packagers.ts';
import { copyContent, plainPath, assertDebugAssets, assertPackageDestination, stagedContentFingerprint, type ContentPlan } from '../../control-panel/src/package-content.ts';
import { buildDelivery, prepareDelivery } from '../../control-panel/src/build-pipeline.ts';
import { artifactInventory, reconcileArtifact, inspectInstalledFolder, type HostedArtifactAdapter } from '../../control-panel/src/hosted-artifact.ts';
import { inspectZip } from '../../control-panel/src/artifact-zip.ts';
import { archiveVerifiedFolder } from '../../control-panel/src/target-access.ts';
import { stagedHostConfig } from '../../control-panel/src/host-package-config.ts';

const invalidFile = /[\\/:*?"<>|\x00-\x1f]/g;
const safeName = (value: string) => {
  const name = value.replace(invalidFile, '-').replace(/[. ]+$/g, '').trim() || 'app';
  return /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name) ? `app-${name}` : name;
};

async function inputFolder(o: PackagerBuildOptions) {
  const root = path.join(path.dirname(o.workDir), 'package-inputs');
  await assertPackageDestination(root, [o.app, o.runtimeDir, ...Object.values(o.pluginDirs ?? {}), ...(o.icon ? [o.icon] : []), ...(o.debug ? [o.debug.cardsDir, o.debug.chartsDir] : [])].filter(Boolean));
  await fs.mkdir(root, { recursive: true });
  return path.join(await fs.mkdtemp(path.join(root, 'desktop-')), 'inputs');
}

function stagedContent(o: PackagerBuildOptions, prefix: string): ContentPlan {
  if (!o.stagedTree) throw new Error('Desktop target requires a verified staged tree');
  return { root: path.join(o.stagedTree.root, prefix), files: Object.entries(o.stagedTree.files)
    .filter(([file]) => file.startsWith(`${prefix}/`))
    .map(([file, hash]) => ({ relative: file.slice(prefix.length + 1), hash })) };
}

/** A package carries the app's own names, not the tool's: the host runs as <package id>.exe, as on a station, and reads app.json beside it. */
const BUILT_HOST = 'app-host.exe', PACKAGED_CONFIG = 'app.json';
const packagedHost = (o: Pick<PackagerBuildOptions, 'identity' | 'projectName'>) => `${metadata(o).id}.exe`;
const packagedName = (name: string, host: string) => name === 'config.json' ? PACKAGED_CONFIG : name === `runtime/${BUILT_HOST}` ? host : name.replace(/^runtime\//, '');
function metadata(o: Pick<PackagerBuildOptions, 'identity' | 'projectName'>) {
  const title = o.identity.title || o.projectName, id = o.identity.id || safeName(title), version = o.identity.version || '0.1.0';
  if (!/^\d+(\.\d+){1,3}$/.test(version)) throw new Error('Package version must be dotted numbers');
  if (!id.trim() || /[\\/:*?"<>|\x00-\x1f]/.test(id) || /[. ]$/.test(id)) throw new Error('Package ID must be a valid file name');
  return { id, title, version };
}
function wrapperFiles(o: Pick<PackagerBuildOptions, 'identity' | 'projectName'>) {
  const { id, title, version } = metadata(o);
  return { 'package.json': JSON.stringify({ id, title, version, executable: packagedHost(o) }, null, 2) + '\n',
    'README.txt': `${title} ${version}\r\n\r\nExtract the whole folder, then run ${packagedHost(o)}.\r\n` };
}
export const desktopArtifact: HostedArtifactAdapter = {
  plan(input) {
    return { version: 1, paths: Object.fromEntries(Object.keys(input.built.files)
      .filter(name => input.project.embed !== false || !name.startsWith('app/'))
      .map(name => [name, packagedName(name, packagedHost(input.project))])), generated: wrapperFiles(input.project) };
  }, inspect: inspectZip,
};

/** Materialises the portable folder before it is zipped. Exported for focused tests. */
export async function stageDesktopPackage(o: PackagerBuildOptions, folder: string): Promise<{ id: string; title: string; version: string }> {
  if (!o.runtimeDir) throw new Error('the desktop package needs the host runtime');
  if (!o.stagedTree) {
    // Compatibility entry point still uses the same pipeline; only the format-only target sees inputs.
    return stageDesktopPackage(await prepareDelivery({ ...o, out: folder }, await inputFolder(o)), folder);
  }
  if (!o.config) throw new Error('Desktop target requires the complete frozen host configuration');
  const { config, bytes: configBytes } = await stagedHostConfig(o.stagedTree, o.config);
  const { id, title, version } = metadata(o);
  const runtime = stagedContent(o, 'runtime'), app = stagedContent(o, 'app');
  const embed = o.embed !== false;
  if (!embed && !o.launchUrl) throw new Error('Publish the app first');
  if (embed) assertDebugAssets(app, config.debug);
  else if (config.url !== o.launchUrl) throw new Error('Published address disagrees with frozen configuration');
  const plugins = o.plugins.map(name => ({ name, content: stagedContent(o, `plugins/${name}`) }));
  const sources = [o.runtimeDir, o.app, ...plugins.map(plugin => plugin.content.root), ...(o.icon ? [o.icon] : [])];
  await assertPackageDestination(folder, sources);
  // The pipeline/target caller owns the destination parent.
  // Reserve an entirely new folder. Never reset or recursively delete caller data.
  await fs.mkdir(folder);
  await copyContent(runtime, folder);
  if (embed) await copyContent(app, path.join(folder, 'app'));
  for (const plugin of plugins) await copyContent(plugin.content, path.join(folder, 'plugins', plugin.name));
  await fs.rename(path.join(folder, BUILT_HOST), path.join(folder, packagedHost(o)));
  await fs.writeFile(path.join(folder, PACKAGED_CONFIG), configBytes, { flag: 'wx' });
  await fs.writeFile(path.join(folder, 'package.json'), wrapperFiles(o)['package.json'], { flag: 'wx' });
  if (o.icon) {
    await fs.copyFile(o.icon, path.join(folder, 'app-icon.png'), constants.COPYFILE_EXCL);
  }
  await fs.writeFile(path.join(folder, 'README.txt'), wrapperFiles(o)['README.txt'], { flag: 'wx' });
  const input = { built: o.stagedTree, project: { ...o, embed }, out: o.out, log: o.log };
  await reconcileArtifact(folder, artifactInventory(input, await desktopArtifact.plan(input)), inspectInstalledFolder);
  return { id, title, version };
}

export const packager = {
  name: 'desktop-package',
  artifact: desktopArtifact,
  needs: { built: true } as const,
  prerequisites: { version: 1 } as const,
  target: 'host' as const,
  standalone: true,
  identityFields: [
    { key: 'id', label: 'Package ID', kind: 'text' as const, required: true, fixed: true, hidden: true, deriveStyle: 'filename' as const },
    { key: 'title', label: 'Title', kind: 'text' as const, required: true },
    { key: 'version', label: 'Version', kind: 'version' as const, required: true, hint: 'each package should use a higher version' },
  ],
  validate(identity: Record<string, unknown>) {
    const errors: Array<{ field: string; message: string }> = [];
    if (typeof identity.id !== 'string' || !identity.id.trim()) errors.push({ field: 'id', message: 'the package ID is required' });
    if (typeof identity.title !== 'string' || !identity.title.trim()) errors.push({ field: 'title', message: 'the package title is required' });
    if (typeof identity.version !== 'string' || !/^\d+(\.\d+){1,3}$/.test(identity.version)) errors.push({ field: 'version', message: 'the version must be dotted numbers' });
    return errors;
  },
  async build(input: PackagerBuildOptions | TargetBuildOptions): Promise<{ file: string; sizeBytes: number }> {
    const o: PackagerBuildOptions = 'built' in input ? {
      ...input.project, stagedTree: input.built, runtimeDir: path.join(input.built.root, 'runtime'), app: path.join(input.built.root, 'app'),
      plugins: [...new Set(Object.keys(input.built.files).flatMap(name => /^plugins\/([^/]+)\//.exec(name)?.[1] ?? []))],
      ...(input.built.files['app-icon.png'] ? { icon: path.join(input.built.root, 'app-icon.png') } : {}),
      out: input.out, workDir: path.join(input.out, 'work'), log: input.log,
    } : input;
    if (!o.stagedTree) return buildDelivery(packager, o, await inputFolder(o));
    const sources = [o.runtimeDir, o.app, ...Object.values(o.pluginDirs ?? {}), ...(o.icon ? [o.icon] : [])];
    await assertPackageDestination(o.workDir, sources); await assertPackageDestination(o.out, sources);
    await fs.mkdir(o.workDir, { recursive: true });
    const generation = await fs.mkdtemp(path.join(o.workDir, 'desktop-')), stage = path.join(generation, 'payload');
    const metadata = await stageDesktopPackage(o, stage);
    await plainPath(o.out, true); await fs.mkdir(o.out, { recursive: true });
    const file = path.join(o.out, `${safeName(metadata.title)}-${metadata.version}.zip`), temporary = path.join(generation, 'package.zip');
    await plainPath(file, true);
    o.log(`desktop folder: ${stage}`);
    const staged = await stagedContentFingerprint(stage);
    await archiveVerifiedFolder(stage, temporary);
    if (await stagedContentFingerprint(stage) !== staged) throw new Error('Package staging changed during archive creation');
    await plainPath(temporary);
    // The pipeline owns final readback and publication. Build only into its quarantine.
    await fs.rename(temporary, file);
    o.log(`desktop candidate: ${file}`);
    return { file, sizeBytes: (await fs.stat(file)).size };
  },
};
