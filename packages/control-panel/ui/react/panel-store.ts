import { createPanelState } from '../panel-state.js';
import type { Snapshot, Store } from './store.ts';
import type { SettingsModel } from './types.ts';
import type { BuildsModel, WorkflowModel } from './workflow-types.ts';
import type { SidebarModel } from './sidebar-shell.tsx';
import type { HeaderRatesModel } from './header-rates.tsx';
import type { RunDockModel } from './run-dock.tsx';

type Models = { settings: SettingsModel; workflow: WorkflowModel; builds: BuildsModel; sidebar: SidebarModel; headerRates: HeaderRatesModel; runDock: RunDockModel };
type Snapshots = { [K in keyof Models]: Snapshot<Models[K]> };

const snapshots: Snapshots = {
  settings: { model: null, epoch: 0 },
  workflow: { model: null, epoch: 0 },
  builds: { model: null, epoch: 0 },
  sidebar: { model: null, epoch: 0 },
  headerRates: { model: null, epoch: 0 },
  runDock: { model: null, epoch: 0 },
};
const listeners = new Set<() => void>();

function slice<K extends keyof Models>(key: K): Store<Models[K]> {
  return {
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => snapshots[key],
    publish(model, { remount = false } = {}) {
      snapshots[key] = { model, epoch: snapshots[key].epoch + (remount ? 1 : 0) } as Snapshots[K];
      for (const listener of [...listeners]) listener();
    },
  };
}

let state: ReturnType<typeof createPanelState> | null = null;

export const panelStore = {
  initialize(request: { page: string | null }) {
    if (state) throw new Error('The panel store is already initialized');
    state = createPanelState(request);
    return state;
  },
  settings: slice('settings'),
  workflow: slice('workflow'),
  builds: slice('builds'),
  sidebar: slice('sidebar'),
  headerRates: slice('headerRates'),
  runDock: slice('runDock'),
};
