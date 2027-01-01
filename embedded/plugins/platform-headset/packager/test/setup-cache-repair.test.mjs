import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { ANDROID_SDK, GRADLE, JDK, LIBRARY, PLATFORM_TOOLS, installLibrary } from '../src/install.mjs';
import { META_HELPER, META_HELPER_DEPENDENCIES, metaHelper, verifiedMetaHelper } from '../src/meta-helper.mjs';
import { createPackager } from '../src/packager.mjs';
import { zipFixture } from './zip-fixture.mjs';

const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const aar = zipFixture([
  ['AndroidManifest.xml', '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="example.browser.helper"/>'],
  ['classes.jar', zipFixture([['META-INF/MANIFEST.MF', 'Manifest-Version: 1.0\r\n\r\n']])],
  ['R.txt', ''],
]);
// Use a locally authored AAR instead of redistributing the real licensed helper.
const pin = { version: META_HELPER.version, size: aar.length, sha256: digest(aar), url: 'https://example.test/browser-helper.aar' };
const corrupt = aar.subarray(0, aar.length - 16);
const verify = dir => verifiedMetaHelper(dir, pin);
const install = fetchImpl => (dir, options) => metaHelper(dir, { ...options, fetchImpl }, pin);

async function workspace(t) {
  const root = await temporaryDirectory(t, { prefix: 'headset-setup-repair' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const sourceRoot = path.join(core, 'embedded/plugins/platform-headset');
  const config = path.join(workspace, 'config/plugins/platform-headset');
  const helperDir = path.join(config, 'tools/meta-helper');
  const helperFile = path.join(helperDir, `androidbrowserhelper-${pin.version}.aar`);
  const context = { core, workspace, plugin: { id: 'platform-headset', sourceRoot }, config: { file: path.join(config, 'config.json'), values: { toolchainConfigured: true, toolchainFile: 'toolchain.json' } } };
  const put = async (file, bytes) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, bytes); };
  const recordFile = path.join(config, 'installed.json');
  const writeRecord = record => put(recordFile, JSON.stringify(record));
  await fs.mkdir(sourceRoot, { recursive: true });
  return { context, config, helperDir, helperFile, recordFile, put, writeRecord };
}

// Source: the approved Headset Setup follow-up makes the existing offline cache refresh discoverable.
test('Setup offers the older managed library cache for refresh, then reports it Ready without changing custom toolchains', async t => {
  const w = await workspace(t), tools = path.join(w.config, 'tools'), root = path.join(w.config, 'toolchain');
  const jdk = path.join(tools, 'jdk'), sdk = path.join(tools, 'android-sdk'), gradle = path.join(tools, 'gradle');
  const platformTools = path.join(tools, 'platform-tools'), userHome = path.join(tools, 'gradle-user');
  const readOnly = path.join(tools, 'gradle-ro-cache'), descriptorFile = path.join(w.config, 'toolchain.json');
  const windows = process.platform === 'win32', java = windows ? 'java.exe' : 'java', adb = windows ? 'adb.exe' : 'adb';
  const command = path.join(gradle, 'bin', windows ? 'gradle.bat' : 'gradle');
  const libraryFiles = [[LIBRARY.module, 'module.exports = {};'], [LIBRARY.notice, 'Apache License, Version 2.0']];
  const writeLibrary = async dir => { for (const [file, contents] of libraryFiles) await w.put(path.join(dir, file), contents); };
  await writeLibrary(root);
  for (const binary of [path.join(jdk, 'bin', java), path.join(sdk, 'platform-tools', adb), path.join(platformTools, adb), path.join(sdk, 'platforms', ANDROID_SDK.platform, 'android.jar'), command]) await w.put(binary, 'Not executed in tests');
  await fs.mkdir(path.join(sdk, 'build-tools', ANDROID_SDK.buildTools), { recursive: true });
  await fs.mkdir(path.join(readOnly, 'modules-2'), { recursive: true });
  const descriptor = {
    version: 1, reviewed: true,
    source: { url: LIBRARY.url, version: LIBRARY.version, sha256: LIBRARY.sha256, license: 'Apache-2.0', notice: LIBRARY.notice },
    module: LIBRARY.module, files: libraryFiles.map(([file, contents]) => ({ path: file, sha256: digest(contents) })),
    jdkPath: jdk, sdkPath: sdk, gradleCommand: command, gradleReadOnlyCache: readOnly, manifestOptions: LIBRARY.manifestOptions,
  };
  const record = {
    jdk: { version: JDK.version, path: jdk }, androidSdk: { version: ANDROID_SDK.version, path: sdk },
    gradle: { version: GRADLE.version, path: gradle, command, userHome }, platformTools: { version: PLATFORM_TOOLS.version, path: platformTools },
    metaHelper: { version: pin.version, path: w.helperDir }, library: { version: LIBRARY.version, path: root, files: libraryFiles.length },
  };
  const oldDescriptor = JSON.stringify(descriptor);
  await w.put(descriptorFile, oldDescriptor);
  await w.writeRecord(record);
  const packager = await createPackager(w.context, { verifyMetaHelper: verify });
  const library = status => status.steps.find(step => step.id === 'library');
  const pending = library(await packager.setupStatus());
  assert.equal(pending.state, 'missing');
  assert.equal(pending.installable, false);
  assert.match(pending.detail, /Install Meta's Android Browser Helper first/);

  await w.put(w.helperFile, aar);
  const stale = await packager.setupStatus();
  assert.equal(stale.state, 'setup-required');
  assert.equal(library(stale).state, 'missing');
  assert.equal(library(stale).installable, windows);
  if (windows) assert.equal(library(stale).termsUrl, LIBRARY.license);
  assert.match(library(stale).detail, /Refresh the offline build cache/);
  assert.equal(await fs.readFile(descriptorFile, 'utf8'), oldDescriptor);
  assert.deepEqual(JSON.parse(await fs.readFile(w.recordFile, 'utf8')), record);

  // A custom offline cache is not made managed by an old receipt left in the same workspace.
  const customCache = path.join(w.config, 'author-cache');
  await fs.mkdir(customCache);
  await w.put(descriptorFile, JSON.stringify({ ...descriptor, gradleReadOnlyCache: customCache }));
  assert.equal(library(await packager.setupStatus()).state, 'ready');
  await w.put(descriptorFile, oldDescriptor);

  const [group, artifact, version] = META_HELPER_DEPENDENCIES.find(dep => dep.startsWith('androidx.browser:')).split(':');
  const dependency = path.join('modules-2', 'files-2.1', group, artifact, version, `${artifact}-${version}.aar`);
  await installLibrary(w.context, {
    log() {}, verifyMetaHelper: verify,
    serveIcon: async () => ({ url: 'http://127.0.0.1/icon.png', close() {} }),
    npm: async (_args, { cwd }) => writeLibrary(cwd),
    gradle: async () => w.put(path.join(userHome, 'caches', dependency), aar),
    buildApk: async (o, _tools, assemble) => assemble(command, o.projectDir, { GRADLE_USER_HOME: o.cacheDir }),
    saveConfig: async values => Object.assign(w.context.config.values, values),
  });
  assert.deepEqual(await fs.readFile(path.join(JSON.parse(await fs.readFile(descriptorFile, 'utf8')).gradleReadOnlyCache, dependency)), aar);
  const refreshed = await packager.setupStatus();
  assert.equal(refreshed.state, 'ready');
  assert.equal(library(refreshed).state, 'ready');
});

// Source: Setup repair must keep a corrupt regular file until a checked replacement can be promoted.
test('the acknowledged helper step replaces corrupt bytes only with the pinned file and reuses it on repeat Install', async t => {
  const w = await workspace(t);
  await w.put(w.helperFile, corrupt);
  let downloads = 0;
  const packager = await createPackager(w.context, { verifyMetaHelper: verify, metaHelper: install(async () => { downloads++; return new Response(aar); }) });
  const step = { step: 'meta-helper', log() {} };
  await assert.rejects(packager.setup({ ...step, acceptTerms: false }), /Accept the Meta Platform Technologies SDK License/);
  assert.deepEqual(await fs.readFile(w.helperFile), corrupt);
  assert.equal(downloads, 0);
  await packager.setup({ ...step, acceptTerms: true });
  assert.deepEqual(await fs.readFile(w.helperFile), aar);
  assert.equal((await packager.setupStatus()).steps.find(s => s.id === 'meta-helper').state, 'ready');
  await packager.setup({ ...step, acceptTerms: true });
  assert.equal(downloads, 1);
  assert.deepEqual(await fs.readdir(w.helperDir), [path.basename(w.helperFile)]);
});

// Source: a wrong pin or cancellation during an explicit repair must preserve the older bytes.
test('a rejected or cancelled helper download leaves the existing copy and no staging file', async t => {
  const w = await workspace(t);
  await w.put(w.helperFile, corrupt);
  const stop = new AbortController();
  for (const [fetch, error, signal] of [
    [async () => new Response(corrupt), /pinned SHA-256/],
    [async () => ({ ok: true, body: (async function* () { yield aar; stop.abort(Error('Repair cancelled')); })() }), /Repair cancelled/, stop.signal],
  ]) {
    const packager = await createPackager(w.context, { metaHelper: install(fetch) });
    await assert.rejects(packager.setup({ step: 'meta-helper', acceptTerms: true, log() {}, signal }), error);
    assert.deepEqual(await fs.readFile(w.helperFile), corrupt);
    assert.deepEqual(await fs.readdir(w.helperDir), [path.basename(w.helperFile)]);
  }
});

// Source: the approved repair must never remove links or write through them.
test('Setup refuses a hard-linked helper and a linked helper directory without removing either link', async t => {
  const w = await workspace(t);
  const target = path.join(w.context.workspace, 'preserve', path.basename(w.helperFile));
  await w.put(target, corrupt);
  await fs.mkdir(w.helperDir, { recursive: true });
  await fs.link(target, w.helperFile);
  const packager = await createPackager(w.context, { metaHelper: install(async () => assert.fail('an unsafe path must not download')) });
  const step = { step: 'meta-helper', acceptTerms: true, log() {} };
  await assert.rejects(packager.setup(step), /unlinked/);
  assert.equal((await fs.lstat(w.helperFile)).nlink, 2);
  assert.deepEqual(await fs.readFile(target), corrupt);
  await fs.unlink(w.helperFile);
  await fs.rmdir(w.helperDir);
  await fs.symlink(path.dirname(target), w.helperDir, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(packager.setup(step), /unlinked/);
  assert.equal(await fs.realpath(w.helperDir), await fs.realpath(path.dirname(target)));
  assert.deepEqual(await fs.readFile(target), corrupt);
});

// Source: a link encountered before promotion remains untouched, even if the path started as a regular file.
test('Setup leaves a link that appeared while the replacement was downloading', async t => {
  const w = await workspace(t);
  const target = path.join(w.context.workspace, 'preserve.aar');
  await w.put(w.helperFile, corrupt);
  await w.put(target, corrupt);
  const packager = await createPackager(w.context, { metaHelper: install(async () => {
    await fs.unlink(w.helperFile);
    await fs.link(target, w.helperFile);
    return new Response(aar);
  }) });
  await assert.rejects(packager.setup({ step: 'meta-helper', acceptTerms: true, log() {} }), /unlinked/);
  assert.equal((await fs.lstat(w.helperFile)).nlink, 2);
  assert.deepEqual(await fs.readFile(target), corrupt);
  assert.deepEqual(await fs.readdir(w.helperDir), [path.basename(w.helperFile)]);
});
