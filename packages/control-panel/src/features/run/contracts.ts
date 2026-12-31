import type { HostRunner } from '../../host-runner.ts';
import type { LiveHands } from '../../hands-live.ts';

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

export interface RunRoutePorts {
  runner: Pick<HostRunner, 'busy' | 'state' | 'logLines' | 'clearLog' | 'setPaused' | 'stop' | 'stopForeign' | 'setCameras' | 'setView'
    | 'setFrameGovernor' | 'setFrameGovernorTuning' | 'setPreviewView' | 'closePreview'>;
  previewProjection(): PreviewScope | null;
  releasePreviewProjection(scope: PreviewScope): void;
  liveHands(): Pick<LiveHands, 'envelope' | 'acknowledge'> | null;
  /** Stop the run and the work its preview and headset left behind, then end the run's scope. */
  stopRun(): Promise<void>;
}
