import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createPackager } from '../../../embedded/plugins/platform-headset/packager/src/packager.mjs';
import { buildApk } from '../../../embedded/plugins/platform-headset/packager/src/mobile-build.mjs';
import { buildDelivery } from '../src/build-pipeline.ts';
import { prepareSourceDelivery } from '../src/source-staging.ts';
import { platformSource } from './helpers/platform-source.ts';

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

test('headset pipeline embeds the source-export bytes before signing, through its bounded tool capability', async t => {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'headset-pipeline-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'user'), sourceRoot = path.join(core, 'embedded/plugins/platform-headset');
  const config = path.join(workspace, 'config/plugins/platform-headset'), keyDir = path.join(config, 'signing/com.example.app');
  for (const dir of [sourceRoot, keyDir]) await fs.mkdir(dir, { recursive: true });
  const keystore = path.join(keyDir, 'android.keystore'), secret = path.join(keyDir, 'secret.json');
  await fs.writeFile(keystore, 'test-only-key'); await fs.writeFile(secret, JSON.stringify({ alias: 'mobile', password: 'test-secret' }));
  const keysBefore = await Promise.all([fs.readFile(keystore), fs.readFile(secret)]);
  const source = await platformSource(root), exported = await prepareSourceDelivery(source, path.join(root, 'export'));
  const app = path.join(root, 'built-app'); await fs.mkdir(app); await fs.writeFile(path.join(app, 'index.html'), '<html>Headset</html>');
  const icon = path.join(root, 'icon.png'), png = Buffer.alloc(24); Buffer.from('89504e470d0a1a0a', 'hex').copy(png); await fs.writeFile(icon, png);
  let signed = false;
  const context = { core, workspace, plugin: { id: 'platform-headset', sourceRoot }, config: { file: path.join(config, 'config.json'), values: {} } };
  const library = {
    JdkHelper: class {},
    AndroidSdkTools: { async create() { return { checkBuildTools: async () => true, zipalign: async () => {},
      apksigner: async (_key: string, _password: string, _alias: string, _again: string, _aligned: string, file: string) => {
        signed = true; await fs.writeFile(file, 'synthetic-signed-package');
      } }; } },
    TwaManifest: class { data: unknown; constructor(data: unknown) { this.data = data; } toJson() { return this.data; } },
    TwaGenerator: class { async createTwaProject(dir: string) { await fs.mkdir(path.join(dir, 'app/src/main'), { recursive: true }); } },
  };
  const beforeEnv = JSON.stringify(process.env);
  const packager = await createPackager(context, { loadToolchain: async () => ({ library, jdkPath: path.join(root, 'jdk'), sdkPath: path.join(root, 'sdk'), manifestOptions: {}, gradleCommand: process.execPath }),
    buildApk: async (o: any, toolchain: any) => buildApk(o, toolchain, async (_command: string, dir: string, env: NodeJS.ProcessEnv) => {
      assert.equal(signed, false, 'embedding must precede signing');
      for (const [name, expected] of Object.entries(exported.files)) assert.equal(hash(await fs.readFile(path.join(dir, 'app/src/main/assets/source', name))), expected, name);
      assert.equal(await fs.readFile(path.join(dir, 'app/src/main/assets/app/index.html'), 'utf8'), '<html>Headset</html>');
      const unsigned = path.join(dir, 'app/build/outputs/apk/release/app-release-unsigned.apk');
      await fs.mkdir(path.dirname(unsigned), { recursive: true });
      // A real subprocess, but no SDK, installation, key generation or device activation.
      await new Promise<void>((resolve, reject) => execFile(process.execPath, ['-e', `require('node:fs').writeFileSync(${JSON.stringify(unsigned)}, 'unsigned')`], { cwd: dir, env, windowsHide: true }, error => error ? reject(error) : resolve()));
    }) });
  const result = await buildDelivery(packager, { app, runtimeDir: '', plugins: [], selection: { input: 'none', display: 'desktop', platform: '' }, source, icon,
    identity: { id: 'com.example.app', title: 'Headset fixture', version: '1.0.0' }, projectName: 'Headset fixture', launchUrl: 'https://example.test/apps/fixture/',
    out: path.join(workspace, 'output'), workDir: path.join(workspace, 'work'), log() {} }, path.join(root, 'staged'));
  assert.equal(await fs.readFile(result.file, 'utf8'), 'synthetic-signed-package'); assert.equal(signed, true);
  assert.equal(JSON.stringify(process.env), beforeEnv);
  assert.deepEqual(await Promise.all([fs.readFile(keystore), fs.readFile(secret)]), keysBefore);
  await assert.rejects(fs.access(path.join(keyDir, 'operation.lock')));
});
