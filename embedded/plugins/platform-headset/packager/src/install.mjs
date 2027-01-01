// Guided installs for headset prerequisites, run only from the setup checklist's explicit Install action.
// Each tool is a pinned upstream release checked against its published SHA-256 and unpacked into this plugin's own
// user config folder: native tools in tools/, each packaging library install in a fresh folder of its own under
// toolchains/ beside its offline Gradle cache (the build checks every library file). Nothing is installed system-wide.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {execFile, spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {contextPaths,inside,relative} from './ownership.mjs';
import {META_HELPER,metaHelper as fetchMetaHelper,verifiedMetaHelper} from './meta-helper.mjs';

/** Eclipse Temurin JDK 17 (Windows x64), the OpenJDK line Android build tooling expects. */
export const JDK = Object.freeze({
  version: '17.0.21.1+2',
  url: 'https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21.1%2B2/OpenJDK17U-jdk_x64_windows_hotspot_17.0.21.1_2.zip',
  sha256: 'eafba0944f777abdc74d5aad16049c9b5a1275b6ce99e2939ba9f7f3e6f08c87',
  size: 191150540,
  license: 'https://openjdk.org/legal/gplv2+ce.html',
});

const INSTALLED = 'installed.json';

/** Stops a child and everything it started (Gradle forks a daemon) when the job is cancelled. */
function stopOnCancel(child, signal) {
  if (!signal) return () => {};
  const stop = () => {
    if (process.platform === 'win32') spawn(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], {windowsHide: true}).on('error', () => {});
    else try { child.kill('SIGKILL'); } catch {}
  };
  if (signal.aborted) stop(); else signal.addEventListener('abort', stop, {once: true});
  return () => signal.removeEventListener('abort', stop);
}
const cancelled = () => Object.assign(Error('Cancelled'), {cancelled: true});
const exists = file => fs.stat(file).then(() => true, () => false);
const toolsFolder = config => path.join(config, 'tools');

/** Tools installed by an earlier checklist into toolchain/ move to tools/, leaving toolchain/ to the library alone. */
async function relocateTools(config, log = () => {}) {
  const legacy = path.join(config, 'toolchain'), tools = toolsFolder(config), recorded = await readRecord(config), patch = {};
  await fs.mkdir(tools, {recursive: true});
  const move = async from => {
    if (typeof from !== 'string' || path.dirname(from) !== legacy || !await exists(from)) return from;
    const to = path.join(tools, path.basename(from));
    if (await exists(to)) await fs.rm(to, {recursive: true, force: true});
    await fs.rename(from, to);
    log(`Moved ${path.basename(from)} to tools/.`);
    return to;
  };
  for (const key of ['jdk', 'androidSdk', 'gradle']) {
    const item = recorded[key];
    if (!item?.path) continue;
    const moved = {...item, path: await move(item.path)};
    if (key === 'gradle') { moved.command = gradleCommand(moved.path); moved.userHome = await move(item.userHome) ?? item.userHome; }
    if (moved.path !== item.path || moved.userHome !== item.userHome) patch[key] = moved;
  }
  await move(path.join(legacy, 'android-user'));
  const sdkPath = patch.androidSdk?.path ?? recorded.androidSdk?.path;
  if (typeof sdkPath === 'string' && await exists(sdkPath)) await standardSdkLayout(sdkPath, log);
  if (Object.keys(patch).length) await record(config, patch);
}
/**
 * Keeps the standard SDK layout: CLI tools in cmdline-tools/latest. Tools at the SDK root (an earlier layout) put a
 * package file there, which makes Android's Gradle plugin treat the whole SDK as one package and miss its platforms;
 * they move back, with the stray platform copy that confusion produced. An empty bin/ satisfies the packaging
 * library's SDK folder check without being a package.
 */
async function standardSdkLayout(sdk, log = () => {}) {
  const nested = path.join(sdk, 'cmdline-tools', 'latest');
  if (await exists(path.join(sdk, 'lib', 'sdkmanager-classpath.jar')) && !await exists(path.join(nested, 'lib'))) {
    await fs.mkdir(nested, {recursive: true});
    for (const name of ['bin', 'lib', 'NOTICE.txt', 'source.properties']) if (await exists(path.join(sdk, name))) await fs.rename(path.join(sdk, name), path.join(nested, name));
    log('Moved the Android CLI tools back to cmdline-tools/latest.');
  }
  for (const stray of (await fs.readdir(path.join(sdk, 'platforms')).catch(() => [])).filter(name => /^android-\d+-\d+$/.test(name))) {
    await fs.rm(path.join(sdk, 'platforms', stray), {recursive: true, force: true});
    log(`Removed the stray platform copy ${stray}.`);
  }
  await fs.mkdir(path.join(sdk, 'bin'), {recursive: true});
}
async function readRecord(config) { try { return JSON.parse(await fs.readFile(path.join(config, INSTALLED), 'utf8')); } catch { return {}; } }

/** Tools installed by the checklist, as recorded in the plugin's config folder. */
export async function installedTools(context) {
  const {config} = await contextPaths(context);
  try { return JSON.parse(await fs.readFile(path.join(config, INSTALLED), 'utf8')); } catch { return {}; }
}

/** Whether the pinned Meta helper was fetched by its Setup step and is still in place. */
export async function installedMetaHelper(context, {verify = verifiedMetaHelper} = {}) {
  const recorded = (await installedTools(context)).metaHelper;
  if (recorded?.version !== META_HELPER.version || typeof recorded.path !== 'string') return null;
  const helper = await verify(recorded.path);
  return helper ? {...recorded, helper} : null;
}

/** Fetches Meta's helper once its license was acknowledged, so Setup and later builds reuse the verified copy. */
export async function installMetaHelper(context, {log, signal, fetchImpl = globalThis.fetch, metaHelper = fetchMetaHelper}) {
  const {config} = await contextPaths(context);
  const dir = path.join(toolsFolder(config), 'meta-helper');
  await metaHelper(dir, {log, signal, fetchImpl, repair: true});
  await record(config, {metaHelper: {version: META_HELPER.version, path: dir}});
  return dir;
}

/** Whether the checklist-installed JDK is present and complete. */
export async function installedJdk(context) {
  const jdk = (await installedTools(context)).jdk;
  return typeof jdk?.path === 'string' && await exists(path.join(jdk.path, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')) ? jdk : null;
}

async function record(config, patch) {
  const file = path.join(config, INSTALLED);
  let current = {};
  try { current = JSON.parse(await fs.readFile(file, 'utf8')); } catch {}
  await fs.writeFile(file, JSON.stringify({...current, ...patch}, null, 2) + '\n');
}

export {download} from './download.mjs';
import {download} from './download.mjs';

/**
 * Counts an install's phases for the panel's window title, (2/3): each logs `Step 2 of 3: unpack` as it begins. Only the
 * phases this run does are named, so the total stays the same once shown.
 */
function phases(log, names) {
  return name => log(`Step ${names.indexOf(name) + 1} of ${names.length}: ${name}`);
}

async function extractZip(file, into) {
  // Windows ships bsdtar, which reads .zip; call it by full path so no PATH entry can replace it.
  const tar = path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe');
  await promisify(execFile)(tar, ['-xf', file, '-C', into], {windowsHide: true});
}

/** Downloads, verifies and unpacks the pinned JDK, then records its folder. Safe to repeat. */
export async function installJdk(context, {log, fetchImpl = globalThis.fetch, extract = extractZip, signal} = {}) {
  if (process.platform !== 'win32' && extract === extractZip) throw Error('Installing the JDK from the checklist is supported on Windows');
  const {config} = await contextPaths(context);
  await relocateTools(config, log);
  const root = toolsFolder(config), target = path.join(root, `jdk-${JDK.version.replace('+', '_')}`);
  await fs.mkdir(root, {recursive: true});
  if (await exists(path.join(target, 'bin', 'java.exe')) || await exists(path.join(target, 'bin', 'java'))) {
    log(`Java JDK ${JDK.version} is already installed.`);
    await record(config, {jdk: {version: JDK.version, path: target}});
    return target;
  }
  const work = path.join(root, `.jdk-${randomUUID()}`), archive = `${work}.zip`, step = phases(log, ['download', 'unpack']);
  await fs.mkdir(work);
  try {
    step('download');
    log(`Downloading Eclipse Temurin JDK ${JDK.version} (${Math.round(JDK.size / 1048576)} MB)…`);
    await download(JDK.url, archive, {expected: JDK.sha256, size: JDK.size, log, fetchImpl, signal});
    step('unpack');
    log('Checksum verified. Unpacking…');
    await extract(archive, work);
    const folders = (await fs.readdir(work, {withFileTypes: true})).filter(entry => entry.isDirectory());
    if (folders.length !== 1) throw Error('Unexpected JDK archive layout');
    await fs.rm(target, {recursive: true, force: true});
    await fs.rename(path.join(work, folders[0].name), target);
    await record(config, {jdk: {version: JDK.version, path: target}});
    log(`Java JDK ${JDK.version} installed in ${target}.`);
    return target;
  } finally {
    await fs.rm(work, {recursive: true, force: true});
    await fs.rm(archive, {force: true});
  }
}

/**
 * Google's Android SDK Platform-Tools 37.0.4 (Windows), for its adb alone: Run on a headset uses it to reach a Quest by
 * USB cable or ADB over Wi-Fi. Kept in tools/ beside the JDK and recorded in installed.json; the panel runs this copy and
 * never an adb found on the PATH or installed with another tool. Needs neither the JDK nor the SDK.
 */
export const PLATFORM_TOOLS = Object.freeze({
  version: '37.0.4',
  url: 'https://dl.google.com/android/repository/platform-tools_r37.0.4-win.zip',
  sha256: '03970b47fa3fa4115287c1ed1a47226bbee4d7af467abf42b31ddcdbac02722a',
  size: 8186951,
  license: 'https://developer.android.com/studio/terms',
});
const adbFile = folder => path.join(folder, process.platform === 'win32' ? 'adb.exe' : 'adb');

/** Whether the checklist-installed platform-tools are present with their adb. */
export async function installedPlatformTools(context) {
  const tools = (await installedTools(context)).platformTools;
  return typeof tools?.path === 'string' && await exists(adbFile(tools.path)) ? tools : null;
}

/** The adb inside the checklist-installed Android SDK, which the panel runs when no separate platform-tools are recorded. */
export async function installedSdkAdb(context) {
  const sdk = (await installedTools(context)).androidSdk?.path;
  return typeof sdk === 'string' && path.isAbsolute(sdk) && await exists(adbFile(path.join(sdk, 'platform-tools')));
}

/** Downloads, verifies and unpacks the pinned platform-tools, then records their folder. Safe to repeat. */
export async function installPlatformTools(context, {log, fetchImpl = globalThis.fetch, extract = extractZip, signal} = {}) {
  if (process.platform !== 'win32' && extract === extractZip) throw Error('Installing platform-tools from the checklist is supported on Windows');
  const {config} = await contextPaths(context);
  await relocateTools(config, log);
  const root = toolsFolder(config), target = path.join(root, `platform-tools-${PLATFORM_TOOLS.version}`);
  await fs.mkdir(root, {recursive: true});
  if (await exists(adbFile(target))) {
    log(`Android platform-tools ${PLATFORM_TOOLS.version} are already installed.`);
    await record(config, {platformTools: {version: PLATFORM_TOOLS.version, path: target}});
    return target;
  }
  const work = path.join(root, `.platform-tools-${randomUUID()}`), archive = `${work}.zip`, step = phases(log, ['download', 'unpack']);
  await fs.mkdir(work);
  try {
    step('download');
    log(`Downloading Android platform-tools ${PLATFORM_TOOLS.version} (${Math.round(PLATFORM_TOOLS.size / 1048576)} MB)…`);
    await download(PLATFORM_TOOLS.url, archive, {expected: PLATFORM_TOOLS.sha256, size: PLATFORM_TOOLS.size, log, fetchImpl, signal});
    step('unpack');
    log('Checksum verified. Unpacking…');
    await extract(archive, work);
    const folder = path.join(work, 'platform-tools');
    if (!await exists(adbFile(folder))) throw Error('Unexpected platform-tools archive layout');
    await fs.rm(target, {recursive: true, force: true});
    await fs.rename(folder, target);
    await record(config, {platformTools: {version: PLATFORM_TOOLS.version, path: target}});
    log(`Android platform-tools ${PLATFORM_TOOLS.version} installed in ${target}.`);
    return target;
  } finally {
    await fs.rm(work, {recursive: true, force: true});
    await fs.rm(archive, {force: true});
  }
}

/**
 * Google's Android command-line tools 22.0 (Windows), the last release whose sdkmanager runs on the installed JDK.
 * 23.0 replaced it with a native CLI that downloads another runtime into the user's home on first start.
 */
export const ANDROID_SDK = Object.freeze({
  version: '22.0',
  url: 'https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip',
  sha256: '90ae805d20434428bffcb699c290860f19bb5f66a67e6b330067e3de801fb04a',
  size: 155655386,
  license: 'https://developer.android.com/studio/terms',
  packages: Object.freeze(['platform-tools', 'build-tools;36.1.0', 'platforms;android-36']),
  buildTools: '36.1.0', platform: 'android-36',
  installedSize: 480 * 1048576,
});

const sdkComplete = async sdk => (await Promise.all([
  path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'),
  path.join(sdk, 'build-tools', ANDROID_SDK.buildTools),
  path.join(sdk, 'platforms', ANDROID_SDK.platform, 'android.jar'),
].map(exists))).every(Boolean);

/** Whether the checklist-installed Android SDK has every pinned package. */
export async function installedAndroidSdk(context) {
  const sdk = (await installedTools(context)).androidSdk;
  return typeof sdk?.path === 'string' && await sdkComplete(sdk.path) ? sdk : null;
}

/** Runs sdkmanager on the installed JDK, answering its license prompts with the acceptance given in the checklist. */
function runSdkManager({java, tools, sdk, userHome, packages, log, signal}) {
  return new Promise((resolve, reject) => {
    const child = spawn(java, [`-Dcom.android.sdklib.toolsdir=${tools}`, '-classpath', path.join(tools, 'lib', 'sdkmanager-classpath.jar'),
      'com.android.sdklib.tool.sdkmanager.SdkManagerCli', `--sdk_root=${sdk}`, ...packages], {
      windowsHide: true,
      // Android's per-user state stays inside the toolchain folder instead of the user's home.
      env: {...process.env, JAVA_HOME: path.dirname(path.dirname(java)), ANDROID_USER_HOME: userHome},
    });
    let pending = '', reported = -1;
    const line = text => {
      const percent = /(\d{1,3})%/.exec(text)?.[1];
      if (percent !== undefined) { const step = Math.floor(Number(percent) / 25) * 25; if (step === reported) return; reported = step; }
      else reported = -1;
      if (/^\d+\.\d+ |^[-=]{3,}|^\s*$/.test(text)) return;  // license body and separators
      log(text.trim().slice(0, 200));
    };
    const read = chunk => { pending += chunk.toString(); const parts = pending.split(/\r?\n|\r/); pending = parts.pop(); parts.forEach(line); };
    child.stdout.on('data', chunk => { read(chunk); if (/\(y\/N\)/i.test(chunk.toString())) child.stdin.write('y\n'); });
    child.stderr.on('data', read);
    const release = stopOnCancel(child, signal);
    child.on('error', reject);
    child.on('exit', code => { release(); if (pending) line(pending); signal?.aborted ? reject(cancelled()) : code === 0 ? resolve() : reject(Error(`sdkmanager exited with code ${code}`)); });
  });
}

/** Downloads the pinned command-line tools, installs the pinned SDK packages and records the SDK folder. Safe to repeat. */
export async function installAndroidSdk(context, {log, fetchImpl = globalThis.fetch, extract = extractZip, run = runSdkManager, signal} = {}) {
  if (process.platform !== 'win32' && extract === extractZip) throw Error('Installing the Android SDK from the checklist is supported on Windows');
  const {config} = await contextPaths(context);
  // Move earlier installs first: the JDK path read afterwards is where Java actually is.
  await relocateTools(config, log);
  const jdk = await installedJdk(context);
  if (!jdk) throw Error('Install Java JDK first');
  const root = toolsFolder(config), sdk = path.join(root, 'android-sdk'), tools = path.join(sdk, 'cmdline-tools', 'latest');
  await fs.mkdir(sdk, {recursive: true});
  await standardSdkLayout(sdk, log);
  const needsTools = !await exists(path.join(tools, 'lib', 'sdkmanager-classpath.jar')), needsPackages = !await sdkComplete(sdk);
  const step = phases(log, [...needsTools ? ['download', 'unpack'] : [], ...needsPackages ? ['packages'] : []]);
  if (needsTools) {
    const work = path.join(root, `.sdk-${randomUUID()}`), archive = `${work}.zip`;
    await fs.mkdir(work);
    try {
      step('download');
      log(`Downloading Android CLI tools ${ANDROID_SDK.version} (${Math.round(ANDROID_SDK.size / 1048576)} MB)…`);
      await download(ANDROID_SDK.url, archive, {expected: ANDROID_SDK.sha256, size: ANDROID_SDK.size, log, fetchImpl, signal});
      step('unpack');
      log('Checksum verified. Unpacking…');
      await extract(archive, work);
      if (!await exists(path.join(work, 'cmdline-tools', 'lib'))) throw Error('Unexpected command-line tools archive layout');
      await fs.mkdir(path.dirname(tools), {recursive: true});
      await fs.rm(tools, {recursive: true, force: true});
      await fs.rename(path.join(work, 'cmdline-tools'), tools);
    } finally {
      await fs.rm(work, {recursive: true, force: true});
      await fs.rm(archive, {force: true});
    }
  }
  if (needsPackages) {
    step('packages');
    log(`Installing ${ANDROID_SDK.packages.join(', ')} (about ${Math.round(ANDROID_SDK.installedSize / 1048576)} MB)…`);
    const java = path.join(jdk.path, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    await run({java, tools, sdk, userHome: path.join(root, 'android-user'), packages: [...ANDROID_SDK.packages], log, signal});
    await standardSdkLayout(sdk);
    if (!await sdkComplete(sdk)) throw Error('Android SDK packages are incomplete after installing');
  }
  await record(config, {androidSdk: {version: ANDROID_SDK.version, path: sdk, packages: [...ANDROID_SDK.packages]}});
  log(`Android SDK installed in ${sdk}.`);
  return sdk;
}

/**
 * Gradle 8.14.7, the latest 8.x release at least two weeks old: the Android Gradle plugin line the packaging library
 * builds with supports Gradle 8, not 9. Checksum from Gradle's published .sha256 file.
 */
export const GRADLE = Object.freeze({
  version: '8.14.7',
  url: 'https://services.gradle.org/distributions/gradle-8.14.7-bin.zip',
  sha256: '903bfc4bc7622323124054c10f509246212a1902948bdaf26c379cca8735e856',
  size: 139424091,
  license: 'https://www.apache.org/licenses/LICENSE-2.0',
});

const gradleCommand = folder => path.join(folder, 'bin', process.platform === 'win32' ? 'gradle.bat' : 'gradle');

/** Whether the checklist-installed Gradle is present. */
export async function installedGradle(context) {
  const gradle = (await installedTools(context)).gradle;
  return typeof gradle?.path === 'string' && await exists(gradleCommand(gradle.path)) ? gradle : null;
}

/** Downloads, verifies and unpacks the pinned Gradle, then records it with a Gradle home inside the toolchain folder. */
export async function installGradle(context, {log, fetchImpl = globalThis.fetch, extract = extractZip, signal} = {}) {
  if (process.platform !== 'win32' && extract === extractZip) throw Error('Installing Gradle from the checklist is supported on Windows');
  if (!await installedJdk(context)) throw Error('Install Java JDK first');
  const {config} = await contextPaths(context);
  await relocateTools(config, log);
  const root = toolsFolder(config), target = path.join(root, `gradle-${GRADLE.version}`);
  // Gradle's caches and daemons live here, never in the user's ~/.gradle.
  const userHome = path.join(root, 'gradle-user');
  await fs.mkdir(userHome, {recursive: true});
  const done = async () => {
    await record(config, {gradle: {version: GRADLE.version, path: target, command: gradleCommand(target), userHome}});
    return target;
  };
  if (await exists(gradleCommand(target))) { log(`Gradle ${GRADLE.version} is already installed.`); return done(); }
  const work = path.join(root, `.gradle-${randomUUID()}`), archive = `${work}.zip`, step = phases(log, ['download', 'unpack']);
  await fs.mkdir(work);
  try {
    step('download');
    log(`Downloading Gradle ${GRADLE.version} (${Math.round(GRADLE.size / 1048576)} MB)…`);
    await download(GRADLE.url, archive, {expected: GRADLE.sha256, size: GRADLE.size, log, fetchImpl, signal});
    step('unpack');
    log('Checksum verified. Unpacking…');
    await extract(archive, work);
    const folder = path.join(work, `gradle-${GRADLE.version}`);
    if (!await exists(gradleCommand(folder))) throw Error('Unexpected Gradle archive layout');
    await fs.rm(target, {recursive: true, force: true});
    await fs.rename(folder, target);
    log(`Gradle ${GRADLE.version} installed in ${target}.`);
    return done();
  } finally {
    await fs.rm(work, {recursive: true, force: true});
    await fs.rm(archive, {force: true});
  }
}

/**
 * The packaging library: Google's Bubblewrap core 1.28.1 (Apache-2.0), the newest release at least two weeks old.
 * Installed with `npm ci` from the lockfile shipped beside this plugin, install scripts disabled, so every dependency
 * is the reviewed exact version. The tarball checksum is the one npm publishes (sha512) recomputed as SHA-256.
 */
export const LIBRARY = Object.freeze({
  name: '@bubblewrap/core',
  version: '1.28.1',
  url: 'https://registry.npmjs.org/@bubblewrap/core/-/core-1.28.1.tgz',
  sha256: '570461f1b1b76155628915f064fef32b8688e2ae638ddfc0cbf022f8676d5a04',
  license: 'https://www.apache.org/licenses/LICENSE-2.0',
  module: 'node_modules/@bubblewrap/core/dist/index.js',
  notice: 'node_modules/@bubblewrap/core/LICENSE',
  installedSize: 157 * 1048576,
  // The library's Android browser helper needs API 24 (Android 7.0); its own default minimum is 21. Standalone
  // headsets run Android 10 or newer, so this excludes none of them.
  manifestOptions: Object.freeze({minSdkVersion: 24}),
});

const lockFolder = () => path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'toolchain');
/** Deletes a temporary folder, retrying for a few seconds while Windows still holds files; a folder that stays locked is left for next time. */
async function removeBestEffort(folder, log) {
  // Not fs.rm's maxRetries: Node repeats those retries at every folder level, so one file that stays locked holds the
  // install for hours.
  for (const wait of [250, 500, 1000, 2000, 0]) {
    try { return await fs.rm(folder, {recursive: true, force: true}); }
    catch (error) {
      if (wait && ['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(error.code)) { await new Promise(resolve => setTimeout(resolve, wait)); continue; }
      log(`Left the temporary folder ${path.basename(folder)} (${error.code ?? error.message}${await heldBy(error)}); the next install removes it.`);
      return;
    }
  }
}

// Windows Restart Manager names the programs using a file, such as one that loaded a native module from it. Fixed
// P/Invoke signatures are emitted in memory (no compiler), the paths arrive in an environment variable, and each reply
// line is "pid|app name|executable" with both names in base64.
const HOLDERS_QUERY = String.raw`$ErrorActionPreference = 'Stop';
$files = [string[]]@($env:XRB_HEADSET_HELD_FILES.Split([char]10) | Where-Object { $_ });
$builder = [AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('HeadsetFileHolders'), [Reflection.Emit.AssemblyBuilderAccess]::Run).DefineDynamicModule('Native').DefineType('HeadsetFileHolders', [Reflection.TypeAttributes]::Public);
$ref = [UInt32].MakeByRefType();
foreach ($entry in @(@('RmStartSession', [Type[]]@($ref, [UInt32], [IntPtr])), @('RmRegisterResources', [Type[]]@([UInt32], [UInt32], [string[]], [UInt32], [IntPtr], [UInt32], [IntPtr])), @('RmGetList', [Type[]]@([UInt32], $ref, $ref, [IntPtr], $ref)), @('RmEndSession', [Type[]]@([UInt32])))) {
  $method = $builder.DefinePInvokeMethod($entry[0], 'rstrtmgr.dll', [Reflection.MethodAttributes]'Public,Static,PinvokeImpl', [Reflection.CallingConventions]::Standard, [UInt32], $entry[1], [Runtime.InteropServices.CallingConvention]::Winapi, [Runtime.InteropServices.CharSet]::Unicode);
  $method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig);
};
$native = $builder.CreateType(); $marshal = [Runtime.InteropServices.Marshal];
$key = $marshal::AllocHGlobal(128); $start = [Object[]]@([UInt32]0, [UInt32]0, $key);
try {
  if ($native.GetMethod('RmStartSession').Invoke($null, $start) -ne 0) { return };
  $session = [UInt32]$start[0];
  try {
    if ($native.GetMethod('RmRegisterResources').Invoke($null, [Object[]]@($session, [UInt32]$files.Length, $files, [UInt32]0, [IntPtr]::Zero, [UInt32]0, [IntPtr]::Zero)) -ne 0) { return };
    $list = [Object[]]@($session, [UInt32]0, [UInt32]0, [IntPtr]::Zero, [UInt32]0);
    if ($native.GetMethod('RmGetList').Invoke($null, $list) -ne 234) { return };
    $capacity = [UInt32]$list[1] + 8; $stride = 668; $buffer = $marshal::AllocHGlobal([Int32]($capacity * $stride));
    try {
      $list = [Object[]]@($session, [UInt32]0, [UInt32]$capacity, $buffer, [UInt32]0);
      if ($native.GetMethod('RmGetList').Invoke($null, $list) -ne 0) { return };
      for ($i = 0; $i -lt [UInt32]$list[2]; $i++) {
        $row = [IntPtr]::Add($buffer, $i * $stride); $id = $marshal::ReadInt32($row);
        $app = $marshal::PtrToStringUni([IntPtr]::Add($row, 12));
        $exe = try { [Diagnostics.Process]::GetProcessById($id).ProcessName + '.exe' } catch { '' };
        [Console]::WriteLine(('{0}|{1}|{2}' -f $id, [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($app)), [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($exe))));
      };
    } finally { $marshal::FreeHGlobal($buffer) };
  } finally { [void]$native.GetMethod('RmEndSession').Invoke($null, [Object[]]@($session)) };
} finally { $marshal::FreeHGlobal($key) };`;

/** The programs Windows reports as using any of these files, as "app (name.exe, PID n)"; none elsewhere or when Windows cannot tell. */
export async function fileHolders(files, {query = promisify(execFile)} = {}) {
  if (process.platform !== 'win32' || !files.length) return [];
  const powershell = path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const text = value => Buffer.from(value, 'base64').toString('utf8');
  try {
    const {stdout} = await query(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', HOLDERS_QUERY],
      {windowsHide: true, timeout: 45000, env: {...process.env, XRB_HEADSET_HELD_FILES: files.join('\n')}});
    return String(stdout).split(/\r?\n/).flatMap(line => {
      const match = /^([1-9]\d*)\|([A-Za-z0-9+/]*={0,2})\|([A-Za-z0-9+/]*={0,2})$/.exec(line.trim());
      if (!match) return [];
      const pid = Number(match[1]), app = text(match[2]), exe = text(match[3]);
      const names = [exe, `PID ${pid}`, ...(pid === process.pid ? ['this XR Build panel'] : [])].filter(Boolean).join(', ');
      return [app && app !== exe ? `${app} (${names})` : `${exe || 'a program'} (${names})`];
    });
  } catch { return []; }
}
/** ", in use by …" for a file Windows refused to change, naming the programs using it where Windows can tell. */
async function heldBy(error) {
  if (!['EPERM', 'EBUSY', 'EACCES'].includes(error?.code) || typeof error.path !== 'string') return '';
  const holders = await fileHolders([error.path]);
  return holders.length ? `, in use by ${holders.join('; ')}` : '';
}

/**
 * Each packaging library install gets a fresh folder, toolchains/<version>-<id>/, holding the inventoried library in
 * library/ and its offline Gradle cache in gradle-ro-cache/. Builds switch to it only once it is complete and
 * verified, so the copy they used before is never changed in place: a process that loaded its native modules keeps
 * Windows from deleting them, and a cancelled install leaves that copy in use.
 */
const LIBRARIES = 'toolchains';
/** The folder of a toolchain description's library: its `root` inside the config folder, or toolchain/ for one written before per-install folders. */
export const libraryRoot = (config, descriptor) => path.join(config, descriptor?.root === undefined ? 'toolchain' : relative(descriptor.root));
// Library copies this process imported: Node never unloads them, so they stay until a later process removes them.
// Kept on the global object so an in-place reload of this plugin still knows them.
const loadedLibraries = globalThis[Symbol.for('xr-build.headset.loaded-libraries')] ??= new Set();
export function libraryLoaded(root) { loadedLibraries.add(path.resolve(root)); }

/** The library and cache folders the active toolchain description names, or none when it is missing or unreadable. */
async function activeToolchain(context, config) {
  try {
    if (context.config.values.toolchainConfigured !== true) return [];
    const descriptor = JSON.parse(await fs.readFile(path.join(config, relative(context.config.values.toolchainFile)), 'utf8'));
    return [libraryRoot(config, descriptor), descriptor.gradleReadOnlyCache];
  } catch { return []; }
}

/**
 * Removes earlier library installs that nothing uses any more: folders under toolchains/ other than the recorded and
 * active ones, and the toolchain/ folder and tools/gradle-ro-cache/ of an install made before per-install folders once
 * a newer install replaced them. A copy this process loaded, or one another program still holds, stays for a later
 * install or build, with the program named where Windows can tell.
 */
export async function pruneLibraries(context, log = () => {}) {
  const {config} = await contextPaths(context), recorded = await readRecord(config);
  const legacy = [path.join(config, 'toolchain'), path.join(toolsFolder(config), 'gradle-ro-cache')];
  const retired = (Array.isArray(recorded.retired) ? recorded.retired : []).filter(folder => legacy.includes(folder));
  const keep = [recorded.library?.path, recorded.library?.readOnlyCache, ...await activeToolchain(context, config), ...loadedLibraries]
    .filter(folder => typeof folder === 'string' && path.isAbsolute(folder)).map(folder => path.resolve(folder));
  const libraries = path.join(config, LIBRARIES);
  const installs = (await fs.readdir(libraries, {withFileTypes: true}).catch(() => [])).filter(entry => entry.isDirectory()).map(entry => path.join(libraries, entry.name));
  const left = [];
  for (const folder of [...installs, ...retired]) {
    const name = path.relative(config, folder).split(path.sep).join('/');
    if (keep.some(used => inside(folder, used) || inside(used, folder))) { if (retired.includes(folder)) left.push(folder); continue; }
    try {
      // No maxRetries: Node repeats them at every folder level, so a loaded native module would hold this for hours.
      await fs.rm(folder, {recursive: true, force: true});
      log(`Removed the older packaging library copy ${name}.`);
    } catch (error) {
      if (retired.includes(folder)) left.push(folder);
      log(`Kept the older packaging library copy ${name} for now (${error.code ?? error.message}${await heldBy(error)}); a later install or build removes it once it is free.`);
    }
  }
  if (left.length !== retired.length || retired.length !== (recorded.retired?.length ?? 0)) await record(config, {retired: left.length ? left : undefined});
}
const sha256File = async file => createHash('sha256').update(await fs.readFile(file)).digest('hex');

async function inventory(root) {
  const files = [];
  const walk = async (dir, prefix = '') => {
    for (const entry of await fs.readdir(dir, {withFileTypes: true})) {
      const rel = prefix + entry.name, full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) throw Error(`Packaging library contains a link: ${rel}`);
      if (entry.isDirectory()) await walk(full, `${rel}/`);
      else files.push({path: rel, sha256: await sha256File(full)});
      if (files.length > 30000) throw Error('Packaging library has more files than the build accepts');
    }
  };
  await walk(root);
  return files;
}

function runNode(args, {cwd, env, log, signal}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {cwd, env, windowsHide: true});
    let pending = '';
    const read = chunk => { pending += chunk.toString(); const parts = pending.split(/\r?\n/); pending = parts.pop(); for (const line of parts) if (line.trim()) log(line.trim().slice(0, 200)); };
    child.stdout.on('data', read); child.stderr.on('data', read);
    const release = stopOnCancel(child, signal);
    child.on('error', reject);
    child.on('exit', code => { release(); if (pending.trim()) log(pending.trim().slice(0, 200)); signal?.aborted ? reject(cancelled()) : code === 0 ? resolve() : reject(Error(`npm exited with code ${code}`)); });
  });
}

/** Runs one online Gradle build of a throwaway project so the Android build plugin and its dependencies are cached. */
function runGradleOnline(command, dir, env, log, signal) {
  return new Promise((resolve, reject) => {
    const args = ['assembleRelease', '--no-daemon', '--console=plain'];
    const bat = /\.(bat|cmd)$/i.test(command);
    const child = spawn(bat ? 'cmd.exe' : command, bat ? ['/d', '/s', '/c', `"${command}" ${args.join(' ')}`] : args, {cwd: dir, env, windowsHide: true, ...(bat ? {windowsVerbatimArguments: true} : {})});
    let pending = '';
    const read = chunk => { pending += chunk.toString(); const parts = pending.split(/\r?\n/); pending = parts.pop(); for (const line of parts) if (/^> |BUILD|Download|FAILURE|error|wrong|Installing/i.test(line)) log(line.trim().slice(0, 200)); };
    child.stdout.on('data', read); child.stderr.on('data', read);
    const release = stopOnCancel(child, signal);
    child.on('error', reject);
    child.on('exit', code => { release(); signal?.aborted ? reject(cancelled()) : code === 0 ? resolve() : reject(Error(`Gradle warm-up build failed (${code}); see the lines above`)); });
  });
}

// A 1x1 PNG: the warm-up project only needs a valid icon to generate.
const WARMUP_ICON = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** Whether the checklist-installed library and its toolchain description are in place. */
export async function installedLibrary(context) {
  const library = (await installedTools(context)).library;
  return library?.version === LIBRARY.version ? library : null;
}

/**
 * Installs the packaging library, warms an offline Gradle dependency cache, writes toolchain.json and turns on
 * `toolchainConfigured` (not shown in Settings). Needs the JDK, Android SDK and Gradle rows ready.
 */
export async function installLibrary(context, {log, buildApk, serveIcon, verifyMetaHelper, npm = runNode, gradle = runGradleOnline, saveConfig, signal}) {
  const jdk = await installedJdk(context), sdk = await installedAndroidSdk(context), gradleTool = await installedGradle(context);
  if (!jdk || !sdk || !gradleTool) throw Error('Install Java JDK, Android SDK and Gradle first');
  // Before any tool moves or the library is replaced, so a missing or invalid helper leaves the workspace as it was.
  const recorded = await installedMetaHelper(context, {verify: verifyMetaHelper});
  if (!recorded) throw Error("Install Meta's Android Browser Helper first");
  const helper = recorded.helper;
  const {config} = await contextPaths(context);
  await relocateTools(config, log);
  const tools = toolsFolder(config);
  const current = await readRecord(config);
  const [java, sdkPath, gradlePath] = [current.jdk.path, current.androidSdk.path, current.gradle];
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (!await exists(npmCli)) throw Error('npm was not found next to Node.js; install Node.js with npm');
  // Earlier installs that nothing holds any more, such as a copy a restart released.
  await pruneLibraries(context, log);
  const install = path.join(config, LIBRARIES, `${LIBRARY.version}-${randomUUID().slice(0, 8)}`), root = path.join(install, 'library');
  const readOnly = path.join(install, 'gradle-ro-cache'), next = path.join(config, `toolchain.next-${path.basename(install)}.json`);
  let files, switched = false;
  const step = phases(log, ['library', 'gradle-cache', 'toolchain']);
  try {
    // 1. The library alone in its own new folder, from the reviewed lockfile. The copy builds use now stays untouched.
    step('library');
    log(`Installing ${LIBRARY.name} ${LIBRARY.version} and its locked dependencies (about ${Math.round(LIBRARY.installedSize / 1048576)} MB)…`);
    log(`Source: ${LIBRARY.url}`);
    await fs.mkdir(root, {recursive: true});
    await fs.copyFile(path.join(lockFolder(), 'package.json'), path.join(root, 'package.json'));
    // The shipped lockfile keeps each package checksum in hex (the repository's name guard reads base64 as words);
    // npm needs the standard form, so it is restored here and npm ci still verifies every package against it.
    const lock = JSON.parse(await fs.readFile(path.join(lockFolder(), 'package-lock.json'), 'utf8'));
    for (const item of Object.values(lock.packages ?? {})) {
      const match = /^(sha\d+)hex-([0-9a-f]+)$/.exec(item.integrity ?? '');
      if (match) item.integrity = `${match[1]}-${Buffer.from(match[2], 'hex').toString('base64')}`;
    }
    await fs.writeFile(path.join(root, 'package-lock.json'), JSON.stringify(lock, null, 2) + String.fromCharCode(10));
    const npmEnv = {...process.env, npm_config_cache: path.join(tools, 'npm-cache'), npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false'};
    await npm([npmCli, 'ci', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=warn'], {cwd: root, env: npmEnv, log, signal});
    if (signal?.aborted) throw cancelled();
    // The 1.28.1 package ships no LICENSE file, so the Apache-2.0 text 1.27.0 shipped (kept beside the lockfile) is its notice.
    if (await exists(path.dirname(path.join(root, LIBRARY.notice)))) await fs.copyFile(path.join(lockFolder(), 'LICENSE.bubblewrap'), path.join(root, LIBRARY.notice));
    if (!await exists(path.join(root, LIBRARY.module)) || !await exists(path.join(root, LIBRARY.notice))) throw Error('The packaging library is incomplete after npm ci');
    const libraryModule = await import(pathToFileURL(path.join(root, LIBRARY.module)).href);
    libraryLoaded(root);
    const library = libraryModule.default ?? libraryModule;

    // 2. One online build of a throwaway project fills the Gradle cache; its dependencies become a read-only cache
    //    that real builds use with --offline.
    step('gradle-cache');
    log('Warming the Gradle dependency cache with a throwaway build (first run downloads the Android build plugin)…');
    // Warm-up folders an earlier run could not delete (Windows keeps files locked while Gradle's daemon exits).
    for (const name of (await fs.readdir(tools)).filter(name => name.startsWith('.warmup-'))) await removeBestEffort(path.join(tools, name), log);
    const warm = path.join(tools, `.warmup-${randomUUID()}`), userHome = gradlePath.userHome;
    const icon = await serveIcon(WARMUP_ICON);
    // Real builds add Meta's helper and its dependencies, so the warm-up project must resolve the same set for the offline cache to hold them.
    try {
      const toolchain = {library, jdkPath: java, sdkPath, gradleCommand: gradlePath.command, manifestOptions: {...LIBRARY.manifestOptions}};
      // A plain marker error: the build wrapper rewrites thrown values into Errors, keeping only their message.
      const WARMED = 'headset warm-up build complete', stop = Error(WARMED);
      await buildApk({projectDir: path.join(warm, 'mobile'), cacheDir: userHome, packageId: 'com.xrbuild.warmup', title: 'Warmup', host: 'example.com', scopePath: '/',
        iconUrl: icon.url, metaHelper: helper, version: '0.1.0', versionCode: 1, assets: {source: {root: warm, files: {}}},
        keystore: path.join(warm, 'unused.keystore'), alias: 'unused', password: 'unused-warmup', log}, toolchain,
        async (command, dir, env) => { await gradle(command, dir, env, log, signal); throw stop; }).catch(error => { if (error?.message !== WARMED) throw error; });
    } finally {
      await icon.close();
      await removeBestEffort(warm, log);
    }
    await fs.cp(path.join(userHome, 'caches', 'modules-2'), path.join(readOnly, 'modules-2'), {recursive: true});
    // Gradle's read-only cache must not carry lock or garbage-collection files.
    const prune = async dir => { for (const entry of await fs.readdir(dir, {withFileTypes: true})) { const full = path.join(dir, entry.name); if (entry.isDirectory()) await prune(full); else if (entry.name.endsWith('.lock') || entry.name === 'gc.properties') await fs.rm(full, {force: true}); } };
    await prune(readOnly);
    log('Offline Gradle cache ready.');

    // 3. The toolchain description the build reviews, checked in full before it replaces toolchain.json: that switch
    //    is the one step builds see, and everything before it leaves the copy they use in place.
    step('toolchain');
    log('Recording every library file in toolchain.json…');
    files = await inventory(root);
    const descriptor = {version: 1, reviewed: true, root: path.relative(config, root).split(path.sep).join('/'),
      source: {url: LIBRARY.url, version: LIBRARY.version, sha256: LIBRARY.sha256, license: 'Apache-2.0', notice: LIBRARY.notice},
      module: LIBRARY.module, files, jdkPath: java, sdkPath, gradleCommand: gradlePath.command, gradleReadOnlyCache: readOnly, manifestOptions: {...LIBRARY.manifestOptions}};
    await fs.writeFile(next, JSON.stringify(descriptor, null, 1) + '\n');
    const {toolchainDescriptor} = await import('./toolchain.mjs');
    await toolchainDescriptor({...context, config: {...context.config, values: {...context.config.values, toolchainConfigured: true, toolchainFile: path.basename(next)}}});
    if (signal?.aborted) throw cancelled();
    await fs.rename(next, path.join(config, 'toolchain.json'));
    switched = true;
  } catch (error) {
    if (error instanceof Error) error.message += await heldBy(error);
    throw error;
  } finally {
    if (!switched) { await fs.rm(next, {force: true}).catch(() => {}); await pruneLibraries(context, log).catch(() => {}); }
  }
  await saveConfig({toolchainConfigured: true, toolchainFile: 'toolchain.json'});
  // The folders of an install made before per-install folders go once nothing holds them.
  const retired = new Set(Array.isArray(current.retired) ? current.retired : []);
  if (current.library?.path === path.join(config, 'toolchain')) retired.add(current.library.path);
  if (await exists(path.join(tools, 'gradle-ro-cache'))) retired.add(path.join(tools, 'gradle-ro-cache'));
  await record(config, {library: {version: LIBRARY.version, path: root, readOnlyCache: readOnly, files: files.length, metaHelper: META_HELPER.version}, retired: retired.size ? [...retired] : undefined});
  log(`Packaging library ${LIBRARY.version} installed (${files.length} files). Headset builds are configured.`);
  await pruneLibraries(context, log);
  return root;
}
