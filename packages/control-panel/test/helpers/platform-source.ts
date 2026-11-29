import fs from 'node:fs/promises';
import path from 'node:path';
import type { SourceDeliveryOptions } from '../../src/source-staging.ts';

/** Minimal frozen neutral app closure; no registry/network or installation required. */
export async function platformSource(root: string): Promise<SourceDeliveryOptions> {
  const owner = path.join(root, 'source-owner'), source = path.join(owner, 'app');
  const write = async (name: string, data: string) => { const file = path.join(owner, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, data); };
  await write('package.json', JSON.stringify({ private: true, packageManager: 'pnpm@9.15.9' }));
  await write('app/package.json', JSON.stringify({ name: 'sample', type: 'module', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime' } }));
  await write('app/index.html', '<html><script type="module" src="/src/main.js"></script></html>');
  await write('app/src/main.js', 'export const value = 42;');
  await write('app/runtime/package.json', JSON.stringify({ name: '@app/runtime', version: '1.0.0', type: 'module', exports: './src/index.js' }));
  await write('app/runtime/src/index.js', 'export const createApp = () => {};');
  await write('pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  app:\n    dependencies:\n      '@app/runtime':\n        specifier: file:./runtime\n        version: link:runtime\n  app/runtime: {}\npackages: {}\nsnapshots: {}\n");
  return { sourceDir: source, dependencyRoot: owner, log() {} };
}
