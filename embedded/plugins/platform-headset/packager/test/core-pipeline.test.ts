import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { createPackager } from '../src/packager.mjs';
import { buildApk, useEmbeddedLauncher } from '../src/mobile-build.mjs';
import { writeGeneratedProject, writeHelper } from './generated-project.mjs';
import { META_HELPER } from '../src/meta-helper.mjs';
import { platformSource } from './platform-source.ts';
import { apkFixture, assetEntries, zipFixture, unzipFixture } from './zip-fixture.mjs';
const { buildDelivery } = await import(pathToFileURL(process.env.XRB_PLUGIN_API ?? path.join(process.env.XRB_CORE!, 'packages/plugin-api/index.ts')).href);
if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
const readZipEntry = async (file: string, name: string) => unzipFixture(await fs.readFile(file)).find(([entry]: [string, Buffer]) => entry === name)[1].toString('utf8');

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

test('headset pipeline embeds the source-export bytes before signing, through its bounded tool capability', async t => {
  const root = await temporaryDirectory(t, { prefix: 'headset-pipeline' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'user'), sourceRoot = path.join(core, 'embedded/plugins/platform-headset');
  const config = path.join(workspace, 'config/plugins/platform-headset'), keyDir = path.join(config, 'signing/com.example.app');
  for (const dir of [sourceRoot, keyDir]) await fs.mkdir(dir, { recursive: true });
  const keystore = path.join(keyDir, 'android.keystore'), secret = path.join(keyDir, 'secret.json');
  await fs.writeFile(keystore, 'test-only-key'); await fs.writeFile(secret, JSON.stringify({ alias: 'mobile', password: 'test-secret' }));
  const keysBefore = await Promise.all([fs.readFile(keystore), fs.readFile(secret)]);
  // The applicable Run settings as the panel hands them to the source a packager asks for.
  const source = { ...await platformSource(root), handPolicy: 'webxr' as const, headsetInputs: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' as const, mode: 'mr' as const } };
  for (const name of ['.hidden', '_parts']) await fs.mkdir(path.join(source.sourceDir, name));
  await fs.writeFile(path.join(source.sourceDir, '.hidden/required.js'), 'export const hidden = true;');
  await fs.writeFile(path.join(source.sourceDir, '_parts/helper.js'), 'export const helper = true;');
  const packageFile = path.join(source.sourceDir, 'package.json'), declaration = JSON.parse(await fs.readFile(packageFile, 'utf8'));
  declaration.imports = { '#hidden': './.hidden/required.js', '#helper': './_parts/helper.js' }; await fs.writeFile(packageFile, JSON.stringify(declaration));
  let exported: { files: Record<string, string> }, targetProject: any;
  const app = path.join(root, 'built-app'); await fs.mkdir(path.join(app, '_chunks'), { recursive: true }); await fs.writeFile(path.join(app, 'index.html'), '<html>Headset</html>');
  await fs.writeFile(path.join(app, '_chunks/code.js'), 'export const chunk = true;');
  const icon = path.join(root, 'icon.png'), png = Buffer.alloc(24); Buffer.from('89504e470d0a1a0a', 'hex').copy(png); await fs.writeFile(icon, png);
  let signed = false;
  const context = { core, workspace, plugin: { id: 'platform-headset', sourceRoot }, config: { file: path.join(config, 'config.json'), values: {} } };
  await fs.writeFile(path.join(config, 'installed.json'), JSON.stringify({ metaHelper: { version: META_HELPER.version, path: path.join(config, 'tools/meta-helper') } }));
  await fs.mkdir(path.join(config, 'tools/meta-helper'), { recursive: true }); await fs.writeFile(path.join(config, 'tools/meta-helper', `androidbrowserhelper-${META_HELPER.version}.aar`), 'fixture');
  const helper = await writeHelper(root);
  const library = {
    JdkHelper: class {},
    AndroidSdkTools: { async create() { return { checkBuildTools: async () => true, zipalign: async (from: string, to: string) => { await fs.copyFile(from.slice(1, -1), to.slice(1, -1)); },
      apksigner: async (_key: string, _password: string, _alias: string, _again: string, aligned: string, file: string) => {
        signed = true; await fs.copyFile(aligned, file);
      } }; } },
    TwaManifest: class { data: unknown; constructor(data: unknown) { this.data = data; } toJson() { return this.data; } },
    TwaGenerator: class { async createTwaProject(dir: string) { await writeGeneratedProject(dir, 'com.example.app'); } },
  };
  const beforeEnv = JSON.stringify(process.env);
  const packager = await createPackager(context, { verifyMetaHelper: async () => helper, loadToolchain: async () => ({ library, jdkPath: path.join(root, 'jdk'), sdkPath: path.join(root, 'sdk'), manifestOptions: {}, gradleCommand: process.execPath }),
    buildApk: async (o: any, toolchain: any) => buildApk(o, toolchain, async (_command: string, dir: string, env: NodeJS.ProcessEnv) => {
      assert.equal(signed, false, 'embedding must precede signing');
      for (const [name, expected] of Object.entries(exported.files)) assert.equal(hash(await fs.readFile(path.join(dir, 'app/src/main/assets/source', name))), expected, name);
      await assert.rejects(fs.access(path.join(dir, 'app/src/main/assets/app')), 'a published-only APK carries no executable app assets');
      const unsigned = path.join(dir, 'app/build/outputs/apk/release/app-release-unsigned.apk');
      await fs.mkdir(path.dirname(unsigned), { recursive: true });
      assert.equal(env.ANDROID_AAPT_IGNORE, '!.');
      assert.match(await fs.readFile(path.join(dir, 'app/build.gradle'), 'utf8'), /ignoreAssetsPattern = "!\."/);
      const apk = await apkFixture(o.assets, { deflate: true });
      // A real subprocess emits a ZIP artifact; SDK/signing remain synthetic in this test.
      await new Promise<void>((resolve, reject) => execFile(process.execPath, ['-e', `require('node:fs').writeFileSync(${JSON.stringify(unsigned)}, Buffer.from(${JSON.stringify(apk.toString('base64'))}, 'base64'))`], { cwd: dir, env, windowsHide: true }, error => error ? reject(error) : resolve()));
    }, async (o: any) => (await library.AndroidSdkTools.create()).apksigner(o.keystore, o.password, o.alias, o.password, o.aligned, o.signed)) });
  const options = { app, runtimeDir: '', plugins: [], selection: { input: 'none', display: 'desktop', platform: '' }, source, icon,
    identity: { id: 'com.example.app', title: 'Headset fixture', version: '1.0.0' }, projectName: 'Headset fixture', embed: false, launchUrl: 'https://example.test/apps/fixture/',
    out: path.join(workspace, 'output'), workDir: path.join(workspace, 'work'), log() {} };
  // Observe the canonical source at the published target boundary in a separate pipeline run.
  // Stop before any target work; no private source-staging API or alternate exporter is used.
  const observed = new Error('source observed');
  await assert.rejects(buildDelivery({ name: 'source-probe', needs: { built: true, source: true },
    async prepare(input: any) { exported = input.source; targetProject = input.project; throw observed; }, async build() { throw observed; },
  }, options, path.join(root, 'source-probe')), (error: unknown) => error === observed);
  assert.ok(exported!);
  const names = Object.keys(exported!.files);
  assert.deepEqual(names.filter(name => /^native\/|(^|\/)config\.json$|\.glb$|app-debug|portable-run|active-run-slot|run-local|presets\.json|signing|keystore/.test(name)), [], 'no host, overlay, models, panel files or keys in Headset source');
  assert.equal(targetProject.embed, false, 'the published launch mode reaches the target');
  assert.equal(targetProject.launchUrl, 'https://example.test/apps/fixture/');
  await assert.rejects(buildDelivery({ name: 'embedded-probe', needs: { built: true, source: true },
    async prepare(input: any) { assert.equal(input.project.embed, true); throw observed; }, async build() { throw observed; },
  }, { ...options, embed: true, launchUrl: undefined }, path.join(root, 'embedded-probe')), (error: unknown) => error === observed);
  await assert.rejects(buildDelivery({ name: 'unpublished-probe', needs: { built: true, source: true }, async build() { throw observed; } },
    { ...options, launchUrl: undefined }, path.join(root, 'unpublished-probe')), /Publish the app first/);
  const result = await buildDelivery(packager, options, path.join(root, 'staged'));
  assert.equal(signed, true);
  // Inspect the delivered APK, independently of the pre-compilation copy and production verifier.
  assert.equal(await readZipEntry(result.file, 'assets/source/.hidden/required.js'), 'export const hidden = true;');
  assert.equal(await readZipEntry(result.file, 'assets/source/_parts/helper.js'), 'export const helper = true;');
  const page = await readZipEntry(result.file, 'assets/source/index.html');
  assert.match(page, /__APP_HAND_POLICY__\s*=\s*"webxr"/); assert.match(page, /"controllerModels":"simple"/, 'source has no model files, so it declares the simple ray');
  assert.doesNotMatch(page, /receipt|presetId|slot:/);
  assert.deepEqual(unzipFixture(await fs.readFile(result.file)).filter(([entry]: [string, Buffer]) => entry.startsWith('assets/app/')), [], 'no executable built-app assets in the APK');
  for (const mode of ['missing', 'changed']) {
    const badPackager = await createPackager(context, { verifyMetaHelper: async () => helper, loadToolchain: async () => ({}), buildApk: async (o: any) => {
      await fs.mkdir(o.projectDir); const file = path.join(o.projectDir, 'bad.apk'), entries = await assetEntries(o.assets);
      const output = mode === 'missing' ? entries.filter(([name]: [string, Buffer]) => !name.includes('/.hidden/'))
        : entries.map(([name, bytes]: [string, Buffer]) => [name, name.includes('/.hidden/') ? Buffer.from('corrupt source') : bytes]);
      await fs.writeFile(file, zipFixture(output)); return file;
    } });
    const version = mode === 'missing' ? '1.0.1' : '1.0.2';
    await assert.rejects(buildDelivery(badPackager, { ...options, identity: { ...options.identity, version } }, path.join(root, `bad-stage-${mode}`)),
      mode === 'missing' ? /missing verified asset assets\/source\/\.hidden\/required.js/ : /verified asset hash mismatch assets\/source\/\.hidden\/required.js/);
    await assert.rejects(fs.access(path.join(options.out, `com.example.app-${version}.apk`)));
  }
  assert.equal(await readZipEntry(result.file, 'assets/source/.hidden/required.js'), 'export const hidden = true;');
  const embeddedPackager = await createPackager(context, { verifyMetaHelper: async () => helper, loadToolchain: async () => ({}), buildApk: async (o: any) => {
    await writeGeneratedProject(o.projectDir, o.packageId);
    await useEmbeddedLauncher(o.projectDir, o.packageId, 31723, '42:'.repeat(31) + '42');
    const launcher = await fs.readFile(path.join(o.projectDir, 'app/src/main/java/com/example/app/EmbeddedLauncher.java'), 'utf8');
    assert.match(launcher, /class EmbeddedLauncher/);
    assert.match(launcher, /Log\.e\(/);
    const manifest = await fs.readFile(path.join(o.projectDir, 'app/src/main/AndroidManifest.xml'), 'utf8');
    for (const name of ['android.permission.INTERNET', 'android.permission.FOREGROUND_SERVICE', 'com.oculus.permission.HAND_TRACKING']) assert.ok(manifest.includes(`<uses-permission android:name="${name}"/>`), name);
    assert.match(manifest, /<uses-feature android:name="oculus\.software\.handtracking" android:required="false"\/>/);
    const file = path.join(o.projectDir, 'embedded.apk'); await fs.writeFile(file, await apkFixture(o.assets)); return file;
  } });
  const { launchUrl: _url, ...embeddedOptions } = options;
  const embedded = await buildDelivery(embeddedPackager, { ...embeddedOptions, embed: true, identity: { ...options.identity, version: '1.0.3' } }, path.join(root, 'embedded-stage'));
  assert.match(await readZipEntry(embedded.file, 'assets/app/index.html'), /Headset/);
  assert.equal(JSON.stringify(process.env), beforeEnv);
  assert.deepEqual(await Promise.all([fs.readFile(keystore), fs.readFile(secret)]), keysBefore);
  await assert.rejects(fs.access(path.join(keyDir, 'operation.lock')));
});
