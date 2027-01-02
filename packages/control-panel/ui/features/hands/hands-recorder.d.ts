// Contract of hands-recorder.js: the provider recorder's controls (record, save, import, replay) for the Hands page.
import type { HandsSession } from './hands-session.js';
import type { HandsView } from './hands-view.js';
import type { ProviderFormat } from './hands-provider-format.js';

export interface ProviderRecorder {
  connect(options?: { producer?: HandsSession; format?: ProviderFormat }): void;
  readonly replaying: boolean;
  dispose(): void;
}

export function mountProviderRecorder(options: {
  actions: HTMLElement;
  status: HTMLElement;
  view: HandsView | null;
  restoreProfile?: () => unknown;
}): ProviderRecorder;
