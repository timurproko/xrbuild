// A sample headset app's Controllers tab for library fixtures. The island is drawn by mountControllerIsland, the call the
// app's Settings card makes; the schemas are answered here the way GET /api/controllers/mappings answers them, from the
// runtime's own built-in schemas and slots, and a binding change is kept in the document.
import { BUILT_IN_SCHEMAS, CONTROLLER_SLOTS, DEFAULT_SCHEMA_ID, builtInSchema } from '/sdk/controller-schemas.js';
import { loadControllerMappings, mountControllerIsland } from '/features/hands/controller-mapping.js';

type Hand = 'left' | 'right';
type Bindings = { left: Record<string, string>; right: Record<string, string> };

export const SAMPLE_CONTROLLER_ACTIONS = [
  { id: 'fire', label: 'Fire', kind: 'button' }, { id: 'reload', label: 'Reload', kind: 'button' }, { id: 'zoom', label: 'Zoom', kind: 'axis' },
];

export interface ControllersSample {
  /** Read-only fields, as while the app runs. */
  running?: boolean;
  /** The saved Headset Run bindings; null shows the app's own mapping. */
  bindings?: Bindings | null;
  /** The schema the app's app.json names; one that is not in the store shows the deleted-mapping note. */
  mapping?: string;
  /** The store's own problem line. */
  problem?: string | null;
  /** Called after a binding change, to draw the card again the way the app does after it saves a Run value. */
  redraw?: () => void;
}

/**
 * Reads the sample schemas into controller-mapping.js before the card draws, so the island shows its fields at once and
 * never its loading line. Returns the settings model's `app.controllers` and `actions.mountControllers` for the sample.
 */
export async function controllersSample({ running = false, bindings = null, mapping = DEFAULT_SCHEMA_ID, problem = null, redraw = () => {} }: ControllersSample = {}) {
  const payload = {
    revision: null, problem, schemas: structuredClone([...BUILT_IN_SCHEMAS]), builtIns: [], slots: CONTROLLER_SLOTS,
    defaultId: DEFAULT_SCHEMA_ID, defaultBindings: builtInSchema(DEFAULT_SCHEMA_ID)!.bindings,
  };
  const api = async (method: string, route: string) => {
    if (method === 'GET' && route === '/api/controllers/mappings') return payload;
    throw new Error(`The library sample does not answer ${method} ${route}.`);
  };
  await loadControllerMappings(api);
  const app = { id: 'sample/headset', manifest: { controllerMapping: mapping, controllerActions: SAMPLE_CONTROLLER_ACTIONS } };
  let saved: Bindings | null = bindings ? structuredClone(bindings) : null;
  const hands: Hand[] = ['left', 'right'];
  return {
    controllers: { running, hands },
    mountControllers: (island: HTMLElement, hand?: Hand) => mountControllerIsland(island, app, {
      hands: hand ? [hand] : hands, heading: !hand, running, api, saved: () => saved,
      edit: (change: (current: Bindings | null) => Bindings) => { saved = change(saved); redraw(); },
    }),
  };
}
