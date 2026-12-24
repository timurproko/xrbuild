// What the Hands page controllers tell its React root: one model of the controls the page itself owns (the source form,
// the view tools, the grid and the side panel's tab), and the callbacks a person's choice comes back through. hands.js
// publishes; page.tsx draws. A controller never queries the page for these controls.
import { flushSync } from 'react-dom';
import { createStore, useStore } from '../store.ts';

export interface Choice { value: string; label: string; disabled?: boolean }

export interface HandsPageState {
  /** The side panel's selected tab (setup, geometry, appearance, post). */
  tab: string;
  provider: { choices: Choice[]; value: string; disabled: boolean; title: string };
  animation: { visible: boolean; value: string; disabled: boolean; choices: Choice[] };
  object: { value: string; choices: Choice[] };
  /** Object position in mm; '' is a field the person is still typing in. */
  position: { x: number | ''; y: number | ''; z: number | '' };
  grid: { opacity: number | ''; color: string };
  /** The View menu's choices, as the JSON list the dropdown keeps. */
  view: string;
  /** The source form's problem line (shown as a toast; the line itself stays hidden), and the 3D view's error line. */
  message: string;
  viewError: string;
  /** The Retry and Use saved block of the source form; `discard` shows Use saved after a conflict. */
  recovery: { visible: boolean; discard: boolean };
  /** Whether the full-screen view's sidebar button, and the sidebar itself, show. */
  fullscreen: { active: boolean; sidebarOpen: boolean };
  /** Tab ids the layout moved into the More menu, in tab order. */
  overflow: Array<{ key: string; label: string }>;
  /** A tab that wants a status dot beside it (`warning` while a layer waits for its prerequisites). */
  dots: Record<string, { dot: 'warning' | 'neutral'; label: string } | undefined>;
  on: HandsPageCallbacks;
}

export interface HandsPageCallbacks {
  provider(value: string): void;
  animation(value: string): void;
  object(value: string): void;
  position(axis: 'x' | 'y' | 'z', value: number): void;
  gridOpacity(value: number): void;
  gridColor(button: HTMLElement): void;
  view(value: string): void;
  retry(): void;
  discard(): void;
  selectTab(key: string, options?: { focus?: boolean }): void;
  resetView(): void;
  toggleSidebar(): void;
}

const none = () => {};
/** What the provider field says on hover: a saved choice waits for the next Start, and a running app fixes the source. */
export const PROVIDER_SAVED_TITLE = 'Provider changes are saved for the next Start or app launch; the active session is not switched.';
export const PROVIDER_FIXED_TITLE = 'The running source is fixed. Stop the app before choosing another provider.';
export const VIEW_CHOICES: Choice[] = [{ value: 'grid', label: 'Grid' }, { value: 'axes', label: 'Axes' }, { value: 'object', label: 'Object' }];
export const ANIMATION_CHOICES: Choice[] = [['still', 'Still'], ['wave', 'Wave'], ['pinch', 'Pinch'], ['grab', 'Grab'], ['point', 'Point and tap'], ['count', 'Count'], ['circle', 'Circle']].map(([value, label]) => ({ value: value!, label: label! }));
export const OBJECT_CHOICES: Choice[] = [['cube', 'Cube'], ['sphere', 'Sphere'], ['suzanne', 'Suzanne']].map(([value, label]) => ({ value: value!, label: label! }));

export const INITIAL_STATE: HandsPageState = {
  tab: 'setup',
  provider: { choices: [], value: '', disabled: true, title: PROVIDER_SAVED_TITLE },
  animation: { visible: false, value: 'still', disabled: false, choices: ANIMATION_CHOICES },
  object: { value: 'cube', choices: OBJECT_CHOICES },
  position: { x: 0, y: 0, z: 0 },
  grid: { opacity: 0.1, color: '#ffffff' },
  view: '[]',
  message: '',
  viewError: '',
  recovery: { visible: false, discard: false },
  fullscreen: { active: false, sidebarOpen: false },
  overflow: [],
  dots: {},
  on: { provider: none, animation: none, object: none, position: none, gridOpacity: none, gridColor: none, view: none, retry: none, discard: none, selectTab: none, resetView: none, toggleSidebar: none },
};

export const handsPageStore = createStore<HandsPageState>();

/** The model now shown; the initial one until a controller publishes. */
export const currentHandsPage = (): HandsPageState => handsPageStore.getSnapshot().model ?? INITIAL_STATE;

/**
 * Merges `patch` into the model and draws before returning: the page's controllers read the result (a field's value, the
 * selected tab) on their next line, as they did when they set the controls themselves.
 */
export function updateHandsPage(patch: Partial<HandsPageState>) {
  flushSync(() => handsPageStore.publish({ ...currentHandsPage(), ...patch }));
}

export const useHandsPage = (): HandsPageState => useStore(handsPageStore).model ?? INITIAL_STATE;
