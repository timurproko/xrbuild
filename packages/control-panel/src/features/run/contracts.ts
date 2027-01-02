import type { ActivityLog } from '../../activity-log.ts';
import type { HostRunner } from '../../host-runner.ts';
import type { LiveHands } from '../../hands-live.ts';
import type { HeadsetRunTiming } from '../../headset-run-timing.ts';
import type { XrInputs } from '../../hand-policy-document.ts';
import type { StampedControllerMapping } from '../../controller-mapping-document.ts';
import type { Project, Manifest } from '../../projects.ts';
import type { Job } from '../../jobs.ts';
import type { HandProfile } from '@app/runtime/core';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { HostLaunchOptions } from '../../host-runner.ts';
import type { AdmittedRunSettings, RunSettingsReceipt } from '../../run-operation-snapshot.ts';
import type { HeadsetLaunch } from '../../headset-adb.ts';
import type { HeadsetGatewayListener, HeadsetRuntimeIdentity } from '../../headset-runtime-gateway.ts';
import type { PreparedHeadsetDev } from '../../headset-dev-prewarm.ts';
import type { Launch } from './launch-sequence.ts';

/** The preview a fullscreen or headset page is bound to: the routes check its scope and change it in place. */
export interface PreviewScope {
  route: string;
  token: string;
  session: string;
  projectId: string;
  fullscreen: boolean;
  projection: 'perspective' | 'orthographic';
  release?: string;
}

/** The built document a preview serves: its project, entry folder and, on a headset, the run's timing. */
export interface PreviewBuiltDocument {
  project: Project;
  entry: string;
  timing?: HeadsetRunTiming;
  testOwner?: object;
}

/** The two launches a project's id and action can name: a browser preview and a Run. */
export type LaunchAction = 'preview' | 'run';

export interface RunRoutePorts {
  activity: Pick<ActivityLog, 'list' | 'append' | 'clear'>;
  runner: Pick<HostRunner, 'busy' | 'state' | 'logLines' | 'clearLog' | 'setPaused' | 'stop' | 'stopForeign' | 'setCameras' | 'setView'
    | 'setFrameGovernor' | 'setFrameGovernorTuning' | 'setPreviewView' | 'closePreview'>;
  previewProjection(): PreviewScope | null;
  releasePreviewProjection(scope: PreviewScope): void;
  liveHands(): Pick<LiveHands, 'envelope' | 'acknowledge'> | null;
  /** Stop the run and the work its preview and headset left behind, then end the run's scope. */
  stopRun(): Promise<void>;
  /** Stop of the run a measurement checked: it leaves a launch that has started nothing alone. */
  stopOwnedRun(): Promise<void>;
  /** The launch of a project's browser preview or Run. The launch adapter in this feature calls it once the projects feature has normalized the project id. */
  launchCore(p: Project, action: LaunchAction, req: IncomingMessage, res: ServerResponse): Promise<boolean>;
}

export interface PreviewFilePorts {
  headsetControllerAssets(pathname: string): { folder: string; file: string } | null;
  headsetPageCurrent(address: URL): boolean;
  headsetBuiltPreview(address: URL): PreviewBuiltDocument | undefined;
  testBrowserDocument(address: URL): PreviewBuiltDocument | undefined;
  previewHandPolicy(p: Project, url: URL): Promise<'off' | 'native' | 'webxr'>;
  previewHeadset(p: Project, url: URL): { inputs: XrInputs; controllers: StampedControllerMapping | null } | null;
  previewControllerMapping(p: Project): Promise<StampedControllerMapping | null>;
  previewHandProfile(url: URL, project?: Project): Promise<HandProfile>;
  previewManifest(p: Project, url: URL): Promise<Manifest>;
  webBuild(p: Project, timing?: HeadsetRunTiming): Job;
  jobs: { wait(job: Job): Promise<Job> };
}

/** How an action is admitted: with the receipt of the page it was started from, or already captured. Without either, as saved now. */
export interface RunAdmission { receipt?: RunSettingsReceipt; settings?: AdmittedRunSettings }
export interface RunOptions extends RunAdmission {
  cameraView?: boolean; handTimeline?: boolean; videoEyeMarker?: boolean;
  /** Host launch options for this run only. */
  hostLaunch?: HostLaunchOptions;
  /** The Build platform whose version this run shows (a run started from Build). */
  versionFrom?: string;
  /** The launch this Run belongs to, when the door already took its lock. */
  launch?: Launch;
}

export type WarmHeadsetTransport = {
  device: { serial: string; id: string }; browser: HeadsetLaunch;
  runtime: { remote: string; identity: HeadsetRuntimeIdentity };
  listener: HeadsetGatewayListener; release: (deadline?: number) => Promise<void>;
};
export type WarmHeadset = {
  key: string; abort: AbortController; expires: ReturnType<typeof setTimeout>;
  dev?: PreparedHeadsetDev; transport?: WarmHeadsetTransport; mapping?: Promise<void>;
};
