// What app.js publishes for the Settings card: plain data (and a few callbacks), never markup. The components draw it.
import type { Attrs, SelectModel, SwitchSides } from '../design-system/components/index.ts';

export interface RunSwitchModel {
  labelId: string;
  label: string;
  tooltip?: string | null;
  checked: boolean;
  disabled: boolean;
  /** The declaration's own DOM attributes (id included), as the Run model names them. */
  attributes: Attrs;
  inverted: boolean;
  /** The ARIA description of a switch that names both positions. */
  description?: string;
  sides?: SwitchSides | null;
}

export interface GeneralModel { dropdowns: Array<SelectModel & { label: string; modeStatus?: string; modeAnnouncement?: string }>; switches: RunSwitchModel[]; modeWarning?: string | null }

export interface MouseModel {
  cursor: SelectModel;
  preview: { shown: string; title: string; image: { src: string; ratio: string } | null };
  scale: { value: number; min: number; max: number; step: number };
  /** Ring's Dot switch; null while the chosen cursor has no options of its own. */
  dot: { on: boolean } | null;
}

type PointerColour = { name: string; label: string; swatchLabel: string; value: string; disabled: boolean };

/** The Runtime card's Pointer tab: the Controller, Ray pointer and Dot groups. */
export interface PointerModel {
  /** Controller models, labelled Style; null while Controllers is off. */
  controller: (SelectModel & { label: string }) | null;
  /** Null while nothing can draw a ray: Hands off and Controllers off or drawing none. */
  ray: {
    /** Hand ray, the group's switch; null while Hands is off. */
    toggle: RunSwitchModel | null;
    /** The colour of every ray; null while no ray is drawn. */
    colour: PointerColour | null;
  } | null;
  dot: {
    toggle: RunSwitchModel;
    fields: {
      style: SelectModel;
      colour: PointerColour;
      scale: { name: string; value: number; min: number; max: number; step: number; disabled: boolean };
    } | null;
  };
  preview: PointerPreviewState | null;
}

export interface PointerPreviewState {
  models: 'off' | 'simple' | 'realistic' | null;
  hands: boolean;
  handRay: boolean;
  look: { rayColor: string; rayDot: boolean; dotStyle: 'dot' | 'ring' | 'ring-dot'; dotScale: number; dotColor: string };
}

export interface HandsModel {
  select: SelectModel;
  presetId: string;
  /** The preset's readiness badge, from the shared status the page keeps current. */
  status: { projectId: string; tone: string; label: string; tooltip: string } | null;
  inUse: Array<{ text: string; running: boolean }>;
}

export interface DebugModel {
  layouts: SelectModel;
  overlay: { on: boolean; empty: boolean };
  closeButton: boolean;
}

/** One of Sync render with tracking's steppers; `attributes` binds a live change to the run that drew it. */
export interface GovernorStepperModel {
  name: string; label: string; unit: string; min: number; max: number; step: number; value: number;
  disabled: boolean; tooltip: string; attributes: Attrs;
}
/**
 * `upscaler`: the Upscaler section's Resolution and Type; `switches`: the Run declaration's other switches placed in Render,
 * under the dropdowns; `syncRender`: Sync render with tracking's switch and steppers.
 */
export interface RenderModel {
  selects: Array<SelectModel & { label: string }>; foveation?: Extract<AppControl, { kind: 'range' }>; upscaler?: Array<SelectModel & { label: string }>; switches?: RunSwitchModel[];
  syncRender?: { toggle: RunSwitchModel; steppers: GovernorStepperModel[] } | null;
}

export type AppControl =
  | { kind: 'select'; select: SelectModel & { label: string } }
  | { kind: 'boolean'; label: string; name: string; checked: boolean; disabled?: boolean; title?: string }
  | { kind: 'text'; label: string; name: string; value: string; hint?: string; hintAsWritten?: boolean; disabled?: boolean; title?: string; error: string | null; maxLength?: number; url: boolean }
  | { kind: 'range'; label: string; name: string; value: number | string; min: number; max: number; step: number; unit: string; disabled?: boolean; title?: string; error: string | null }
  | { kind: 'number'; label: string; name: string; value: number | string; min: number; max: number; step: number; disabled?: boolean; title?: string; error: string | null };

export type LibraryField =
  | { kind: 'color'; label: string; name: string; value: string; error: string | null }
  | { kind: 'select'; select: SelectModel & { label: string } };

export interface AppModel {
  /** The app's own settings: General (settings no section names), then each section its app.json declares. */
  own: Array<{ key: string; title: string; controls: AppControl[] }>;
  libraries: Array<{ id: string; title: string; fields: LibraryField[] }>;
  /** Present where the platform declares controller sides; the map itself is an imperative island. */
  controllers: { running: boolean; hands: Array<'left' | 'right'> } | null;
}

export interface Recovery {
  replaced: { message: string; running: boolean } | null;
  kept: Array<{ document: string; reason: string }>;
  refreshError: string | null;
}

export interface SettingsActions {
  /** Runs `render` between measuring `card`'s height and easing it to its new one; without `card`, the whole project column eases. */
  animateHeights(render: () => void, card?: HTMLElement): void;
  /** Mounts or refreshes the Run presets menu in `slot`, or closes it when the app has none (`slot` null). */
  syncRunPresets(slot: HTMLElement | null): void;
  /** The Run presets menu's own element, kept between redraws; the card places it in its heading. */
  presetsSlot(): HTMLElement;
  /** Fills and wires the Controllers island with one hand's bindings, or every declared side's; returns what to undo on removal. */
  mountControllers(island: HTMLElement, hand?: 'left' | 'right'): (() => void) | void;
  /** Work that reads the finished card: status chips fitted to their line, and the like. */
  afterRender(card: HTMLElement): void;
  /** Shows the Plugins page with the Agents plugin selected. */
  restartPanel(): void;
}

export interface SettingsModel {
  ownerId: string;
  /** Names the dropdowns' scope: which app and platform the shown values belong to. */
  scope: string;
  /** The features the active Run platform shows (run-settings-features). */
  features: string[];
  recovery: Recovery | null;
  presetsMenu: boolean;
  /** The Domain field, on Desktop's Main tab; null where the platform has no Main. */
  main: Extract<AppControl, { kind: 'text' }> | null;
  general: GeneralModel | null;
  mouse: MouseModel | null;
  pointer: PointerModel | null;
  hands: HandsModel | null;
  debug: DebugModel | null;
  /** The app whose AI settings the AI section loads and saves itself. */
  ai: { projectId: string; agentsEnabled?: boolean; locked?: boolean; packageable?: boolean } | null;
  render: RenderModel | null;
  app: AppModel;
  actions: SettingsActions;
}
