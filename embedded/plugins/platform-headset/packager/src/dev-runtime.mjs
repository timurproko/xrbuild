// Optional local Run APK. This is not the published app launcher or an app signing identity.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { locked, plain, read } from './ownership.mjs';
import { privateProcess, toolEnvironment } from './private-process.mjs';
import { privateStorage } from './private-storage.mjs';
import { verifyIdentity } from './identity-lifecycle.mjs';
import { signingHelper, signApk } from './apk-signing.mjs';
import { ANDROID_SDK, download } from './install.mjs';

export const PACKAGE_ID = 'dev.xrbuild.devlauncher';
const VERSION = 1;
const ORIGIN = 'http://localhost:8444';
export const META_HELPER = Object.freeze({
  version: '2.5.0', size: 74909,
  url: 'https://repo.maven.apache.org/maven2/com/meta/androidbrowserhelper/androidbrowserhelper/2.5.0/androidbrowserhelper-2.5.0.aar',
  sha256: 'a0e883795b12f079241c1db52226f47cd6bd27fc74e849454f4eff4d80380cac',
  license: 'https://developer.oculus.com/licenses/oculussdk/',
});
const hash = data => createHash('sha256').update(data).digest('hex');
const exec = promisify(execFile);
const receiptName = 'runtime.json';
const exists = file => fs.lstat(file).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; });
const javaOf = toolchain => path.join(toolchain.jdkPath, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
const buildTools = toolchain => path.join(toolchain.sdkPath, 'build-tools', ANDROID_SDK.buildTools);

export async function inspectRuntimeApk(file, toolchain, signal) {
  await plain(file);
  const signer = path.join(buildTools(toolchain), 'lib', 'apksigner.jar');
  await plain(signer);
  const { stdout } = await exec(javaOf(toolchain), ['-jar', signer, 'verify', '--print-certs', file], {
    env: toolEnvironment(), windowsHide: true, timeout: 12_000, maxBuffer: 128 * 1024, signal,
  }).catch(() => { throw Error('Could not verify the XR Build Dev APK signature'); });
  const rows = [...stdout.matchAll(/^Signer #(\d+) certificate SHA-256 digest: ([a-f0-9]{64})\s*$/gim)];
  if (rows.length !== 1 || rows[0][1] !== '1') throw Error('XR Build Dev needs exactly one APK signer');
  return rows[0][2].toUpperCase().match(/../g).join(':');
}

async function directory(dir) {
  await plain(dir, true);
  if (await exists(dir)) { await privateStorage(dir); return; }
  await fs.mkdir(dir, { mode: 0o700 });
  await privateStorage(dir, { create: true });
}

async function runtimeKey(root, toolchain, signal) {
  const dir = path.join(root, PACKAGE_ID), paths = { signingRoot: root };
  if (await exists(dir)) return verifyIdentity(paths, PACKAGE_ID, toolchain, { signal });
  const temp = path.join(root, '.preparing-' + randomUUID());
  await directory(temp);
  try {
    const keystore = path.join(temp, 'android.keystore'), secret = path.join(temp, 'secret.json');
    const alias = 'runtime', password = randomBytes(32).toString('base64url');
    const input = Buffer.from(`${password}\n${password}\n\n`);
    try {
      await privateProcess(path.join(toolchain.jdkPath, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool'), [
        '-genkeypair', '-storetype', 'JKS', '-keystore', keystore, '-alias', alias, '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=XR Build Dev',
      ], { input, signal });
    } finally { input.fill(0); }
    await privateStorage(keystore, { create: true });
    await fs.writeFile(secret, JSON.stringify({ alias, password }) + '\n', { flag: 'wx', mode: 0o600 });
    await privateStorage(secret, { create: true });
    await verifyIdentity(paths, path.basename(temp), toolchain, { signal });
    await privateProcess(javaOf(toolchain), [signingHelper, 'publish', temp, dir], { signal });
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
  return verifyIdentity(paths, PACKAGE_ID, toolchain, { signal });
}

export function runtimeProject() {
  const defaultUrl = `${ORIGIN}/`;
  return {
    'settings.gradle': "rootProject.name = 'XRBuildDev'\ninclude ':app'\n",
    // Same repository identities and dependency versions as Headset setup's offline Bubblewrap cache.
    'build.gradle': "buildscript { repositories { google(); jcenter() }; dependencies { classpath 'com.android.tools.build:gradle:8.9.1' } }\nallprojects { repositories { google(); jcenter() } }\n",
    'gradle.properties': 'android.useAndroidX=true\n',
    'app/build.gradle': `plugins { id 'com.android.application' }
android {
  namespace '${PACKAGE_ID}'; compileSdk 36; buildToolsVersion '${ANDROID_SDK.buildTools}'
  defaultConfig { applicationId '${PACKAGE_ID}'; minSdk 24; targetSdk 34; versionCode ${VERSION}; versionName '1.0' }
  compileOptions { sourceCompatibility JavaVersion.VERSION_17; targetCompatibility JavaVersion.VERSION_17 }
  lint { checkReleaseBuilds = false }
}
dependencies {
  implementation files('libs/androidbrowserhelper.aar')
  implementation 'org.jetbrains.kotlin:kotlin-bom:1.8.22'
  implementation 'org.jetbrains.kotlinx:kotlinx-coroutines-bom:1.7.3'
  implementation 'androidx.annotation:annotation:1.9.1'
  implementation 'androidx.core:core:1.17.0'
  implementation 'androidx.appcompat:appcompat:1.7.0'
  implementation 'com.google.guava:guava:33.4.8-android'
  implementation 'androidx.browser:browser:1.10.0'
}
`,
    'app/src/main/res/xml/network_security_config.xml': '<network-security-config><base-config cleartextTrafficPermitted="false"/><domain-config cleartextTrafficPermitted="true"><domain>localhost</domain></domain-config></network-security-config>',
    'app/src/main/AndroidManifest.xml': `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET"/>
  <uses-permission android:name="com.oculus.permission.HAND_TRACKING"/>
  <uses-feature android:name="android.hardware.vr.headtracking" android:version="1" android:required="false"/>
  <uses-feature android:name="oculus.software.handtracking" android:required="false"/>
  <queries><package android:name="com.oculus.browser"/></queries>
  <application android:allowBackup="false" android:label="XR Build Dev" android:theme="@android:style/Theme.Translucent.NoTitleBar" android:networkSecurityConfig="@xml/network_security_config">
    <meta-data android:name="com.oculus.ossplash.background" android:value="passthrough-contextual"/>
    <activity android:name=".LauncherActivity" android:exported="true" android:screenOrientation="landscape" android:alwaysRetainTaskState="true">
      <meta-data android:name="horizonos.pwa.APP_MODE" android:value="immersive"/>
      <meta-data android:name="android.support.customtabs.trusted.DEFAULT_URL" android:value="${defaultUrl}"/>
      <meta-data android:name="android.support.customtabs.trusted.FALLBACK_STRATEGY" android:value="none"/>
      <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/><category android:name="com.oculus.intent.category.VR"/></intent-filter>
    </activity>
    <activity android:name="com.meta.androidbrowserhelper.trusted.FocusActivity" android:exported="false"/>
  </application>
</manifest>`,
    [`app/src/main/java/${PACKAGE_ID.replaceAll('.', '/')}/LauncherActivity.java`]: `package ${PACKAGE_ID};
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;
import com.meta.androidbrowserhelper.trusted.TwaLauncher;

public final class LauncherActivity extends com.meta.androidbrowserhelper.trusted.LauncherActivity {
    private Uri selected = Uri.parse("${defaultUrl}");
    @Override protected void launchTwa() {
        final Intent intent = getIntent();
        final Uri url = intent.getData();
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || url == null || !url.isHierarchical()
          || !"http".equals(url.getScheme()) || !"localhost:8444".equals(url.getEncodedAuthority())
          || url.getFragment() != null || !"runtime".equals(url.getQueryParameter("app-headset-entry"))
          || !"enter".equals(url.getQueryParameter("app-xr"))
          || url.getQueryParameter("app-immersive-run") == null
          || !url.getQueryParameter("app-immersive-run").matches("[a-f0-9-]{36}")) {
            reject("Open an app from Headset Run on your PC.");
            return;
        }
        selected = url;
        super.launchTwa();
    }
    @Override protected Uri getLaunchingUrl() { return selected; }
    @Override protected TwaLauncher.FallbackStrategy getFallbackStrategy() {
        return (context, builder, provider, done) -> reject("Could not open XR Build Dev.");
    }
    private void reject(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); finish(); }
}
`,
  };
}

async function buildRuntime({ root, work, helper, toolchain, key, signal }) {
  for (const [name, content] of Object.entries(runtimeProject())) {
    const file = path.join(work, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content, { flag: 'wx' });
  }
  const libs = path.join(work, 'app/libs'); await fs.mkdir(libs);
  await fs.copyFile(helper, path.join(libs, 'androidbrowserhelper.aar'));
  const cache = path.join(root, 'gradle');
  for (const dir of [cache, path.join(work, 'android-user'), path.join(work, 'temp')]) await directory(dir);
  const env = toolEnvironment({
    JAVA_HOME: toolchain.jdkPath, ANDROID_HOME: toolchain.sdkPath, ANDROID_USER_HOME: path.join(work, 'android-user'),
    GRADLE_USER_HOME: cache, GRADLE_RO_DEP_CACHE: toolchain.gradleReadOnlyCache ?? '',
    TEMP: path.join(work, 'temp'), TMP: path.join(work, 'temp'),
  });
  const cmd = toolchain.gradleCommand;
  if (/["%&|<>^!\r\n]/.test(cmd) || /["%&|<>^!\r\n]/.test(work)) throw Error('XR Build Dev needs plain tool and storage paths');
  const args = ['-p', work, 'assembleRelease', '--offline', '--no-daemon', '-Pandroid.builder.sdkDownload=false'];
  const batch = /\.(bat|cmd)$/i.test(cmd);
  const script = path.join(work, 'gradle-offline.cmd');
  if (batch) await fs.writeFile(script, `@echo off\r\ncall "${cmd}" -p "${work}" assembleRelease --offline --no-daemon -Pandroid.builder.sdkDownload=false\r\nexit /b %errorlevel%\r\n`, { flag: 'wx' });
  await privateProcess(batch ? 'cmd.exe' : cmd, batch ? ['/d', '/c', 'call', script] : args, { env, signal, timeout: 300_000 })
    .catch(() => { throw Error('Could not build XR Build Dev offline. Complete the Headset Build setup to provision its Android toolchain and dependency cache.'); });
  const unsigned = path.join(work, 'app/build/outputs/apk/release/app-release-unsigned.apk');
  const aligned = path.join(work, 'aligned.apk'), signed = path.join(work, 'runtime.apk');
  await plain(unsigned);
  await privateProcess(path.join(buildTools(toolchain), process.platform === 'win32' ? 'zipalign.exe' : 'zipalign'), ['-p','4', unsigned, aligned], { signal });
  await signApk({ ...key, aligned, signed, signal }, toolchain);
  return signed;
}

export function developmentRuntime(load, { fetchImpl = globalThis.fetch, build = buildRuntime, inspect = inspectRuntimeApk } = {}) {
  const fileAt = root => path.join(root, 'runtime-' + VERSION + '.apk');
  async function installed(root) {
    try {
      const metadata = JSON.parse(await read(path.join(root, receiptName)));
      if (metadata.packageId !== PACKAGE_ID || metadata.version !== VERSION || !/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(metadata.fingerprint)) return null;
      return { packageId: PACKAGE_ID, fingerprint: metadata.fingerprint, apk: fileAt(root), sha256: metadata.sha256 };
    } catch (error) { if (error.code === 'ENOENT') return null; throw Error('XR Build Dev local state is unreadable; preserve the signing key'); }
  }
  return {
    termsUrl: META_HELPER.license,
    async identity(root) { const result = await installed(root); return result && { packageId: PACKAGE_ID, fingerprint: result.fingerprint }; },
    async inspect(file, signal) { return inspect(file, await load(), signal); },
    async prepare(root, { acceptTerms, log, signal }) {
      if (acceptTerms !== true) throw Error('Accept the Meta Platform Technologies SDK license before installing XR Build Dev');
      const toolchain = await load().catch(() => { throw Error('Complete the Headset Build toolchain setup before installing XR Build Dev. You can still Run in Meta Browser.'); });
      await plain(root, true);
      await fs.mkdir(path.dirname(root), { recursive: true }); await directory(root);
      return locked(path.join(root, 'runtime.lock'), async () => {
        const existing = await installed(root);
        if (existing) {
          if (hash(await read(existing.apk, 16 * 1024 * 1024)) !== existing.sha256 || await inspect(existing.apk, toolchain, signal) !== existing.fingerprint) throw Error('XR Build Dev cached APK changed; preserve its signing key');
          return existing;
        }
        const helper = path.join(root, 'androidbrowserhelper-' + META_HELPER.version + '.aar');
        const staging = path.join(root, '.helper-' + randomUUID());
        if (!await exists(helper)) {
          try {
            log('Downloading the approved Meta Android Browser Helper 2.5.0');
            await download(META_HELPER.url, staging, { expected: META_HELPER.sha256, size: META_HELPER.size, log: () => {}, fetchImpl, signal });
            await fs.rename(staging, helper);
          } finally { await fs.rm(staging, { force: true }); }
        }
        if (hash(await read(helper, META_HELPER.size)) !== META_HELPER.sha256) throw Error('The Meta Android Browser Helper pin does not match');
        const work = path.join(root, '.apk-' + randomUUID()); await directory(work);
        try {
          if (await exists(fileAt(root)) && !await exists(path.join(root, PACKAGE_ID))) throw Error('XR Build Dev signing key is missing; restore its private backup before installing');
          const key = await runtimeKey(root, toolchain, signal);
          log('Building and signing XR Build Dev on this PC');
          const signed = await build({ root, work, helper, toolchain, key, signal });
          const bytes = await read(signed, 16 * 1024 * 1024);
          const fingerprint = await inspect(signed, toolchain, signal);
          await plain(fileAt(root), true);
          const publish = path.join(work, 'verified.apk');
          await fs.writeFile(publish, bytes, { flag: 'wx' });
          await fs.rename(publish, fileAt(root));
          await fs.writeFile(path.join(work, receiptName), JSON.stringify({ packageId: PACKAGE_ID, version: VERSION, fingerprint, sha256: hash(bytes) }), { flag: 'wx' });
          await fs.rename(path.join(work, receiptName), path.join(root, receiptName));
          return installed(root);
        } finally { await fs.rm(work, { recursive: true, force: true }); }
      });
    },
  };
}
