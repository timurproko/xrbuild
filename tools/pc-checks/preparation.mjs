// What a Debug Test prepares before Play, each the work behind one Prerequisites row that preparationFor (parts.mjs) declares.
// The panel runs it from the row's button as a job (packages/control-panel/src/debug-test-preparation.ts), and test helpers
// run it before they start a check (fixtures/check-options.mjs). A check never calls any of it after Play: it is handed what
// was prepared and only starts the app (packages/control-panel/test/debug-test-window-setup.test.ts holds that).
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { headsetPackageIdentity } from './headset-package.mjs';
import { diagnosticText } from './diagnostics.mjs';
export { headsetPackageAdb } from './headset-package.mjs';
import { debugRunValues, headsetCheckSource } from './headset-test-settings.mjs';

const execAdb = promisify(execFile);
const ID = headsetPackageIdentity.id;
const encode = id => String(id).split('/').map(encodeURIComponent).join('/');
const appName = project => String(project.manifest?.name ?? project.name ?? '') || String(project.id);
const within = (root, file) => { const rel = path.relative(root, file); return !!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel); };

/** A request to the local panel, as the checks make them, without a test's session: no test runs while a row prepares. */
export async function panelRequest(port, method, route, body, timeoutMs = 120000) {
  const base = `http://127.0.0.1:${port}`, headers = { accept: 'application/json' };
  if (method !== 'GET') { headers.origin = base; headers['content-type'] = 'application/json'; }
  const res = await fetch(base + route, { redirect: 'error', method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!res.ok) throw Object.assign(new Error(`${method} ${route} answered ${res.status}: ${data && typeof data === 'object' && data.error ? data.error : String(text).slice(0, 300)}`), { status: res.status });
  return data;
}

/** The test copy's folder for an app: one copy per app, which every test of that app reuses while the app stays the same. */
export const copyFolder = appId => `pc-test-${createHash('sha256').update(String(appId)).digest('hex').slice(0, 12)}`;
/** Whether a project is a test copy, which Debug Tests never offers as the app to test. */
export const isTestCopy = projectId => /(?:^|\/)pc-test-[0-9a-f]{12}$/.test(String(projectId));

/**
 * Makes the test copy of `app`: removes an older copy of it, then duplicates the app with its files as they are now. Its
 * Run settings are written from the app's saved ones each time a test starts, so a settings change needs no new copy.
 */
export async function prepareAppCopy({ port, app, log = () => {} }) {
  const { projects = [] } = await panelRequest(port, 'GET', '/api/projects');
  const source = projects.find(p => p.id === app);
  if (!source) throw new Error('The chosen app is no longer in the workspace.');
  const folder = copyFolder(app), label = `${appName(source)} (test copy)`;
  for (const old of projects.filter(p => String(p.id).split('/').at(-1) === folder)) {
    log('Removing the older test copy.');
    await panelRequest(port, 'POST', `/api/projects/${encode(old.id)}/delete`, {});
  }
  log(`Copying ${appName(source)}.`);
  const copy = await panelRequest(port, 'POST', `/api/projects/${encode(app)}/duplicate`, { folder, name: label });
  return { id: copy.id, dir: copy.dir, folder, label };
}

/** Where the panel keeps what Debug Tests prepared: the built test package and the record of each row. */
export const preparedFolder = workspace => path.join(workspace, '.xrb', 'state', 'debug-tests');

/** Runs the panel's package job for a project and follows it to its end, logging its lines. */
export async function packageJob(run, api, sleep, receipt, version, watchPackage) {
  const record = text => run.log.record(diagnosticText(String(text)));
  const lines = [], stop = watchPackage?.(decodeURIComponent(run.id), line => lines.push(diagnosticText(String(line))));
  const output = job => { for (const line of stop ? lines : job?.lines ?? []) record(`Package job line: ${line}`); };
  let job;
  try {
    let started;
    try { started = await api(run.port, 'POST', `/api/projects/${run.id}/package`, { receipt, version }, 600000); }
    catch (error) { record(`Package request failed: ${error.message}`); output(); throw error; }
    const until = Date.now() + 1800000;
    try {
      do { job = await api(run.port, 'GET', `/api/jobs/${started.id}`); if (['done', 'failed', 'cancelled'].includes(job.state)) break; await sleep(1000); } while (Date.now() < until);
    } catch (error) { record(`Package job request failed: ${error.message}`); output(job); throw error; }
    if (job?.state !== 'done' || !job.result?.zip) {
      record(`Package job: ${job?.state ?? 'no job'}${job?.error ? `: ${job.error}` : ''}`);
      output(job);
      throw new Error(`Headset package did not finish: ${job?.error ?? job?.state ?? 'no job'}.`);
    }
    return job;
  } finally { stop?.(); }
}

/**
 * Builds the Embedded Headset package from a temporary UI Kit copy with UI Kit's saved Headset settings and the Debug Tests
 * headset defaults, keeps the package in the panel's state folder and removes the copy. Resolves to the kept package, its
 * SHA-256 and its version, which the installed app on the Quest is compared with.
 */
export async function buildTestPackage({ port, workspace, projectsRoot, log = () => {}, watchPackage, sleep = ms => delay(ms) }) {
  const folder = `pc-test-package-${randomUUID().slice(0, 8)}`, name = headsetPackageIdentity.title;
  log('Copying UI Kit and preparing its package settings.');
  const project = await panelRequest(port, 'POST', `/api/projects/${encode('bundled:ui-kit')}/duplicate`, { folder, name });
  const id = encode(project.id);
  try {
    const check = await panelRequest(port, 'GET', `/api/projects/${id}`);
    const headset = { ...(check.manifest.plugins?.headset ?? {}), ...headsetPackageIdentity };
    delete headset.embed;
    const manifest = { ...check.manifest, target: 'webxr', platform: 'headset', plugins: { ...check.manifest.plugins, headset } };
    await panelRequest(port, 'PUT', `/api/projects/${id}/manifest`, { manifest, mtimeMs: check.manifestMtimeMs });
    const saved = await panelRequest(port, 'GET', `/api/projects/${encode('bundled:ui-kit')}/portable-run/platform/headset`);
    let view = await panelRequest(port, 'GET', `/api/projects/${id}/portable-run`);
    if (view.platform !== 'headset') {
      await panelRequest(port, 'PUT', `/api/projects/${id}/active-run-slot`, { platform: 'headset', revision: view.slotRevision });
      view = await panelRequest(port, 'GET', `/api/projects/${id}/portable-run`);
    }
    const values = debugRunValues(saved?.values ?? view.values, 'headset', false, headsetCheckSource(projectsRoot, project.dir, folder));
    await panelRequest(port, 'PUT', `/api/projects/${id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision, values });
    const receipt = (await panelRequest(port, 'GET', `/api/projects/${id}/portable-run/build`)).receipt;
    const version = `${Math.floor(Date.now() / 1000) % 200000 + 1}.0.0`;
    log('Building the headset package.');
    const job = await packageJob({ port, id, log: { record: log } }, panelRequest, sleep, receipt, version, watchPackage);
    const apk = await fs.realpath(job.result.zip), builds = await fs.realpath(path.join(workspace, 'builds'));
    if (!within(builds, apk) || !apk.toLowerCase().endsWith('.apk')) throw new Error('The package result is outside the workspace builds folder.');
    const kept = path.join(preparedFolder(workspace), 'embedded-check.apk'), next = `${kept}.${process.pid}.tmp`;
    await fs.mkdir(path.dirname(kept), { recursive: true });
    await fs.copyFile(apk, next);
    await fs.rename(next, kept);
    return { apk: kept, sha256: await fileSha256(kept), version };
  } finally {
    await panelRequest(port, 'POST', `/api/projects/${id}/delete`, {}).catch(error => log(`Could not remove the temporary UI Kit copy: ${error.message}`));
  }
}

export async function fileSha256(file) {
  const hash = createHash('sha256');
  hash.update(await fs.readFile(file));
  return hash.digest('hex');
}

/** The one Quest adb lists over USB, or why the test app cannot be installed on it now. */
export async function usbQuest(adb, exec = execAdb) {
  const listing = (await exec(adb, ['devices', '-l'], { timeout: 10000, windowsHide: true })).stdout;
  const usb = listing.split(/\r?\n/).map(line => /^(\S+)\s+device\b/.exec(line.trim())).filter(match => match && !match[1].includes(':'));
  return usb.length === 1 ? { serial: usb[0][1] } : { problem: usb.length ? 'Connect only one Quest by USB' : 'Connect the Quest by USB' };
}

/** The version of the test app installed on the Quest, or null when none is. */
export async function installedTestVersion(adb, serial, exec = execAdb) {
  let listed;
  try { listed = (await exec(adb, ['-s', serial, 'shell', 'pm', 'path', ID], { timeout: 15000, windowsHide: true })).stdout; }
  catch (error) { if (error.code === 1) return null; throw error; }
  if (!/^package:\/[^\r\n]+/m.test(listed)) return null;
  const dump = (await exec(adb, ['-s', serial, 'shell', 'dumpsys', 'package', ID], { timeout: 15000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 })).stdout;
  return /versionName=(\S+)/.exec(dump)?.[1] ?? null;
}

/**
 * Transfers and installs the kept test package on the Quest, replacing an older test app (and one signed by another identity,
 * which it removes first), then verifies that the Quest now holds this package's version.
 */
export async function installTestPackage({ adb, serial, apk, version, log = () => {}, exec = execAdb }) {
  const install = () => exec(adb, ['-s', serial, 'install', '-r', '-d', apk], { timeout: 600000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 });
  log('Transferring and installing the test app.');
  try { await install(); }
  catch (error) {
    if (!/INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures do not match/i.test(`${error.stdout ?? ''}${error.stderr ?? ''}${error.message}`)) throw new Error(`The Quest did not install the test app: ${String(error.stderr || error.message).trim().split(/\r?\n/).at(-1)}`);
    log('Removing a test app signed by another identity.');
    await exec(adb, ['-s', serial, 'uninstall', ID], { timeout: 60000, windowsHide: true });
    await install();
  }
  log('Verifying the installed test app.');
  const installed = await installedTestVersion(adb, serial, exec);
  if (installed !== version) throw new Error('Could not verify the installed test app.');
}
