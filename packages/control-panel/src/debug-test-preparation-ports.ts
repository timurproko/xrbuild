import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { buildTestPackage, fileSha256, headsetPackageAdb, installedTestVersion, installTestPackage, panelRequest, prepareAppCopy, preparedFolder, usbQuest } from '@xr-build/pc-checks/preparation';
import { verifyInstalledPackage } from '@xr-build/pc-checks/installed-package';
import { localDependencyFingerprint, type BuildInputs } from './build-inputs.ts';
import type { HeadsetConnection, HeadsetLink, HeadsetStatus } from './headset-adb.ts';
import type { Job, JobRunner } from './jobs.ts';
import type { Manifest, Project } from './projects.ts';
import { buildEnvironmentPackage } from './environment-preparation.ts';
import type { RunSettingsReceipt } from './run-operation-snapshot.ts';
import type { PreparationPorts } from './debug-test-preparation.ts';

const exec = promisify(execFile);
const UI_KIT = 'bundled:ui-kit';
/** What preparation uses of the panel, which server.ts hands in. */
type PanelParts = {
  editableManifest(p: Project): Manifest;
  rebuild: { browserBuild: { buildInputsOf(p: Project, m: Manifest): Promise<BuildInputs> } };
  jobs: Pick<JobRunner, 'on' | 'off' | 'wait' | 'cancel'>;
  packageBuild(project: Project, options: { receipt: RunSettingsReceipt; version: string; testEnvironment?: import('@app/runtime/core').EnvironmentPresetId }): Promise<Job>;
  headsetStatus(connection: HeadsetConnection, fresh?: boolean): Promise<HeadsetStatus>;
  headsetAdb(): Promise<HeadsetLink>;
  startJob(...args: Parameters<JobRunner['start']>): Job;
};

/**
 * Debug Tests' preparation through the panel itself: a test copy is duplicated as Duplicate does, the test package is built
 * by the panel's Package job, and the Quest is reached through the adb Headset setup recorded. Every row's work runs as one
 * panel job, so it shows in the same progress dialog and status bar as Install and Rebuild.
 */
export function testPreparationPorts({ panel, core, port, workspace, projects, findProject }: {
  panel: PanelParts; core: string; port: number; workspace: string; projects: string; findProject(id: string): Promise<Project>;
}): PreparationPorts {
  const manifestOf = (p: Project) => { try { return panel.editableManifest(p); } catch { return p.manifest; } };
  const digest = async (id: string) => {
    const p = await findProject(id).catch(() => null), m = p && manifestOf(p);
    return p && m ? (await panel.rebuild.browserBuild.buildInputsOf(p, m)).digest : null;
  };
  const adb = () => headsetPackageAdb(workspace);
  const watchPackage = (projectId: string, line: (text: string) => void) => {
    const listener = (job: Job, text: string) => { if (job.kind === 'package' && job.projectId === projectId) line(text); };
    panel.jobs.on('line', listener);
    return () => { panel.jobs.off('line', listener); };
  };
  return {
    folder: preparedFolder(workspace),
    digest,
    // UI Kit's files and saved Headset settings, the runtime and component library copies it packs, and XR Build's version.
    packageInputs: async () => {
      const kit = await findProject(UI_KIT);
      const [inputs, local, saved, head] = await Promise.all([digest(UI_KIT), localDependencyFingerprint(kit.dir),
        panelRequest(port, 'GET', `/api/projects/${encodeURIComponent(UI_KIT)}/portable-run/platform/headset`).catch(() => null),
        exec('git', ['-C', core, 'rev-parse', 'HEAD'], { windowsHide: true, timeout: 3000 }).then(result => result.stdout.trim(), () => 'unknown')]);
      return createHash('sha256').update(JSON.stringify({ format: 1, inputs, local, values: saved?.values ?? null, head })).digest('hex');
    },
    copy: (app, log) => prepareAppCopy({ port, app, log }),
    build: log => buildTestPackage({ port, workspace, projectsRoot: projects, log, watchPackage }),
    buildEnvironment: (app, source, pair, variant, log, signal) => buildEnvironmentPackage({ port, workspace, findProject, digest, build: (project, options) => panel.packageBuild(project, options), jobs: panel.jobs }, app, source, pair, variant, log, signal),
    sha256: file => fileSha256(file).catch(() => null),
    quest: async () => usbQuest(await adb()),
    installed: async serial => installedTestVersion(await adb(), serial),
    install: async (serial, built, log) => installTestPackage({ adb: await adb(), serial, apk: built.apk, version: built.version, log }),
    wifi: async () => {
      const wifi = await panel.headsetStatus('wifi', true);
      if (wifi.quest?.transport === 'wifi' && !wifi.problem) return { ready: true, cable: false };
      const cable = await panel.headsetStatus('cable');
      return cable.quest?.transport === 'usb' && !cable.problem ? { ready: false, cable: true }
        : { ready: false, cable: false, reason: wifi.waiting ? 'Put on the Quest so it answers over Wi-Fi, or connect it by USB' : 'Connect the Quest by USB to set it up' };
    },
    setUpWifi: async log => { await (await panel.headsetAdb()).connect('wifi', log); },
    identify: file => verifyInstalledPackage(file),
    job: (title, work) => panel.startJob('test-preparation', null, title, async ctx => { await work(line => ctx.line(line), ctx.signal); }),
  };
}
