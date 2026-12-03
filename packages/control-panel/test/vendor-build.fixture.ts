import path from 'node:path';
import type { TestContext } from 'node:test';
import { digest } from '../src/package-content.ts';
import { scanDeliveryFile } from '../src/delivery-scan.ts';
import { summarizePathFindings } from '../src/vendor-path-reviews.ts';
import type { PackagerBuildOptions } from '../src/packagers.ts';
import { reviewFixture } from './vendor-review.fixture.ts';
import { peFixture } from './pe.fixture.ts';

export function vendorPE(paths = ['R:/supplier/build/library.cpp']) {
  const data = peFixture(['kernel32.dll']); Buffer.from(paths.join('\0') + '\0').copy(data, 3001); return data;
}
export async function vendorBuildFixture(t: TestContext, sidecar = false) {
  const f = await reviewFixture(t, vendorPE());
  f.review.findings = summarizePathFindings((await scanDeliveryFile(f.source, 'library.dll', true, undefined, true)).paths);
  await f.write('owner/bin/provider.dll', peFixture(['library.dll']));
  f.manifest.files.unshift({ from: 'bin', include: ['provider.dll'], redistributable: true });
  const sidecarPath = 'LICENSES/vendor-path-reviews.json';
  if (sidecar) f.manifest.vendorPathExceptions = sidecarPath;
  const save = async () => {
    if (sidecar) await f.write(`owner/${sidecarPath}`, { version: 1, files: [f.review] });
    await f.write('owner/bin/xrb-runtime.json', f.manifest);
  };
  await save();
  await f.write('built/index.html', '<html>Portable application</html>');
  await f.write('host/xrb-host.exe', 'neutral host');
  await f.write('host/mesh-supervisor.exe', 'neutral supervisor');
  await f.write('projects/package.json', { private: true, packageManager: 'pnpm@9.15.9' });
  await f.write('projects/app/package.json', { name: 'sample', type: 'module', scripts: { dev: 'node main.js', build: 'node main.js' }, dependencies: { '@app/runtime': 'file:./runtime' } });
  await f.write('projects/app/index.html', '<html><script type="module" src="./main.js"></script></html>');
  await f.write('projects/app/main.js', 'export const value = 42;');
  await f.write('projects/app/runtime/package.json', { name: '@app/runtime', version: '1.0.0', type: 'module', exports: './index.js' });
  await f.write('projects/app/runtime/index.js', 'export const createApp = () => {};');
  await f.write('projects/pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings: {}\nimporters:\n  .: {}\n  app:\n    dependencies:\n      '@app/runtime':\n        specifier: file:./runtime\n        version: link:runtime\n  app/runtime: {}\npackages: {}\nsnapshots: {}\n");
  const selection = { input: 'provider', inputs: ['provider'], display: 'desktop', platform: '' };
  const options: PackagerBuildOptions = { app: path.join(f.root, 'built'), runtimeDir: path.join(f.root, 'host'),
    plugins: ['provider'], pluginDirs: { provider: path.join(f.root, 'owner/bin') }, pluginPayloads: { provider: f.context },
    selection, config: { ...selection, plugins: {} }, identity: { id: 'portable', title: 'Portable', version: '1.0.0' }, projectName: 'Portable',
    out: path.join(f.root, 'out'), workDir: path.join(f.root, 'work'), log() {} };
  const sourceOptions = { sourceDir: path.join(f.root, 'projects/app'), dependencyRoot: path.join(f.root, 'projects'), native: options, log() {} };
  const replace = async (data: Buffer) => {
    await f.write('dependencies/supplier/library.dll', data); f.review.sha256 = await digest(f.source);
    await f.write('owner/deps.lock.json', { 'supplier/library.dll': f.review.sha256 });
  };
  return { ...f, options, sourceOptions, save, replace, sidecarPath };
}
