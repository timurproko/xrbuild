import type { HostRunner } from '../../host-runner.ts';
import type { LiveHands } from '../../hands-live.ts';
import type { HeadsetRunTiming } from '../../headset-run-timing.ts';
import type { XrInputs } from '../../hand-policy-document.ts';
import type { StampedControllerMapping } from '../../controller-mapping-document.ts';
import type { Project, Manifest } from '../../projects.ts';
import type { Job } from '../../jobs.ts';
import type { HandProfile } from '@app/runtime/core';
import type { IncomingMessage, ServerResponse } from 'node:http';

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

export interface RunRoutePorts {
  runner: Pick<HostRunner, 'busy' | 'state' | 'logLines' | 'clearLog' | 'setPaused' | 'stop' | 'stopForeign' | 'setCameras' | 'setView'
    | 'setFrameGovernor' | 'setFrameGovernorTuning' | 'setPreviewView' | 'closePreview'>;
  previewProjection(): PreviewScope | null;
  releasePreviewProjection(scope: PreviewScope): void;
  liveHands(): Pick<LiveHands, 'envelope' | 'acknowledge'> | null;
  /** Stop the run and the work its preview and headset left behind, then end the run's scope. */
  stopRun(): Promise<void>;
  /** The panel's own preview state and build the preview file serving reads. */
  preview: PreviewFilePorts;
  /** The projects feature's lookup, read per request so its test seam still applies. */
  resolveProject(id: string, method: string, rest: string[]): Promise<Project>;
  /** The launch core of a project's browser preview or Run, which stays in the Panel until the launch move. */
  launchProject(p: Project, method: string, rest: string[], req: IncomingMessage, res: ServerResponse): Promise<boolean>;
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
