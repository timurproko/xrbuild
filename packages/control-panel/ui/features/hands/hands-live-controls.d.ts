// Contract of hands-live-controls.js: the header's Start, Stop, Pause and tracking rate for the Hands page.
import type { HandsSnapshot, HandsBadge } from './hands-types.ts';
import type { HandsSession, HandsLifecycle } from './hands-session.js';
import type { HandsView } from './hands-view.js';

export interface HandsLiveControls {
  update(next: HandsLifecycle): void;
  dispose(): void;
}

export interface HandsLivePage {
  animationValues?: string[];
  openSetup?(): void;
  patchAnimation?(patch: { value?: string; visible?: boolean; disabled?: boolean }): void;
}

export function mountHandsLiveControls(options: {
  session: HandsSession;
  view: HandsView | null;
  load(): Promise<HandsSnapshot>;
  provider?: HTMLSelectElement | HTMLElement;
  onTracking?(tracking: HandsBadge | null): void;
  page?: HandsLivePage;
}): HandsLiveControls;
