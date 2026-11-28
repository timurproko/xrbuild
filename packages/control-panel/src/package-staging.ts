// Resolve and stage the delivery closure, independently of the output format.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { handProfile } from '../../sdk/src/hand-profile.ts';
import { handPolicyDocument } from './hand-policy-document.ts';
import type { PackagerBuildOptions } from './packagers.ts';
export { prepareDelivery as stagePackagerInputs } from './build-pipeline.ts';
import { appContent, hostContent, pluginContent, portableHostConfig, iconContent, assertPackageDestination, copyContent, verifyContent, STAGED_MANIFEST, digest } from './package-content.ts';

export async function resolvePackagerInputs(options: PackagerBuildOptions, staticProjectRoot = false) {
  const hosted = !!options.runtimeDir;
  const profile = options.handProfile ?? options.selection.handProfile;
  const snapshot = profile ? handProfile(profile) : undefined;
  if (!hosted && (options.plugins.length || Object.keys(options.pluginDirs ?? {}).length || options.config)) throw new Error('WebXR package inputs must not contain host runtime state');
  const config = hosted ? portableHostConfig(options) : undefined;
  const app = await appContent(options.app, staticProjectRoot), runtime = hosted ? await hostContent(options.runtimeDir) : null;
  const plugins = await Promise.all(options.plugins.map(async name => ({ name, content: await pluginContent(options.pluginDirs?.[name] ?? path.join(options.runtimeDir, 'plugins', name), options.pluginPayloads?.[name], options.log) })));
  const iconHash = options.icon ? await iconContent(options.icon) : null;
  const sources = [options.app, ...(hosted ? [options.runtimeDir] : []), ...plugins.flatMap(plugin => [plugin.content.root, ...plugin.content.files.flatMap(file => file.source ? [file.source] : [])]), ...(options.icon ? [options.icon] : [])];
  for (const [key, value] of Object.entries(options.identity)) if (/secret|password|token|credential|signing|certificate|private.?key/i.test(key) || typeof value !== 'string' || value.length > 4096 || /^(?:[a-zA-Z]:[\\/]|[\\/]|file:)/i.test(value)) throw new Error('Package identity contains private or machine-local state');
  await assertPackageDestination(options.out, sources); await assertPackageDestination(options.workDir, sources);
  return { options, hosted, snapshot, config, app, runtime, plugins, iconHash, sources };
}

export async function stageResolvedInputs(closure: Awaited<ReturnType<typeof resolvePackagerInputs>>, folder: string): Promise<PackagerBuildOptions> {
  const { options, hosted, snapshot, config, app, runtime, plugins, iconHash, sources } = closure;
  await assertPackageDestination(folder, sources);
  await fs.mkdir(path.dirname(folder), { recursive: true }); await fs.mkdir(folder);
  await fs.writeFile(path.join(folder, 'config.json'), JSON.stringify(config ?? {}, null, 2) + '\n', { flag: 'wx' });
  await copyContent(app, path.join(folder, 'app'));
  if (options.handPolicy) {
    const index = path.join(folder, 'app', 'index.html');
    await fs.writeFile(index, handPolicyDocument(await fs.readFile(index, 'utf8'), options.handPolicy, snapshot));
  }
  if (runtime) await copyContent(runtime, path.join(folder, 'runtime'));
  const pluginDirs: Record<string, string> = {};
  for (const plugin of plugins) {
    const target = path.join(folder, 'plugins', plugin.name);
    await copyContent(plugin.content, target);
    await fs.writeFile(path.join(target, STAGED_MANIFEST), JSON.stringify({ version: 1, files: plugin.content.files.map(file => file.relative) }), { flag: 'wx' });
    pluginDirs[plugin.name] = target;
  }
  let icon: string | undefined;
  if (options.icon) {
    icon = path.join(folder, 'app-icon.png'); await fs.copyFile(options.icon, icon, constants.COPYFILE_EXCL);
    if (await iconContent(options.icon) !== iconHash || await iconContent(icon) !== iconHash) throw new Error('Package icon changed during input staging');
  }
  await Promise.all([verifyContent(app), ...(runtime ? [verifyContent(runtime)] : []), ...plugins.map(plugin => verifyContent(plugin.content))]);
  const declared = ['config.json', ...app.files.map(file => `app/${file.relative}`), ...(runtime?.files.map(file => `runtime/${file.relative}`) ?? []), ...plugins.flatMap(plugin => [...plugin.content.files.map(file => `plugins/${plugin.name}/${file.relative}`), `plugins/${plugin.name}/${STAGED_MANIFEST}`]), ...(icon ? ['app-icon.png'] : [])];
  const files = Object.freeze(Object.fromEntries(await Promise.all(declared.map(async relative => [relative, await digest(path.join(folder, relative))]))));
  return { stagedTree: Object.freeze({ root: folder, fingerprint: '', files }), app: path.join(folder, 'app'), runtimeDir: hosted ? path.join(folder, 'runtime') : '',
    ...(hosted ? { pluginDirs } : {}), plugins: [...options.plugins], selection: { input: options.selection.input, ...(options.selection.inputs ? { inputs: [...options.selection.inputs] } : {}), display: options.selection.display, platform: options.selection.platform },
    handPolicy: options.handPolicy, handProfile: snapshot, projectName: options.projectName, identity: { ...options.identity }, config, launchUrl: options.launchUrl,
    icon, iconColor: options.iconColor, out: options.out, workDir: options.workDir, log: options.log };
}
