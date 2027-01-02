// The Hands page's view of the server's answers. Server-owned shapes are imported from the panel's own source, never copied.
import type { HandSessions } from '../../../src/hand-session.ts';
import type { CorrectionChoice } from '../../../src/hand-correction-state.ts';
import type { MeshChoice } from '../../../src/hand-mesh-state.ts';

/** A provider, layer or app as the panel names it: its owner and id. */
export interface HandsKey { owner: string; id: string }

export interface HandsSource extends HandsKey { label?: string; version?: string }

export interface HandsProvider extends HandsKey {
  label: string;
  available: boolean;
  transport?: string;
  reason?: string;
  runtimeState?: unknown;
}

/** The app a running Hands session belongs to (GET /api/hands `runningApp`). */
export interface HandsRunningApp { projectId: string; presetId: string; [field: string]: unknown }

export interface HandsDrawing {
  skeleton?: boolean;
  mesh?: boolean;
  raw?: boolean;
  layer?: boolean;
  axes?: boolean;
  meshStyle?: { color: string; brightness: number };
}

/** GET /api/hands: the selected preset, its provider choices and everything the page draws from them. */
/** The mesh look a preset keeps; the page reads the mesh colour and brightness and leaves other fields to the viewport. */
export interface HandsAppearance { meshColorLinear?: number[]; meshBrightness?: number; [field: string]: unknown }

export interface HandsSnapshot {
  presetId: string;
  revision: string;
  registryRevision?: string;
  providers: HandsProvider[];
  selected: HandsKey | null;
  initial?: boolean;
  choiceRequired?: boolean;
  applies?: 'runtime' | 'next-launch';
  presetProblem?: string | null;
  runtime: boolean;
  runningApp?: HandsRunningApp | null;
  handState?: string | null;
  drawing?: HandsDrawing | null;
  profile?: { appearance?: HandsAppearance; [field: string]: unknown } | null;
  appearanceDefaults?: HandsAppearance;
  delivery?: string | null;
  deliveryState?: string | null;
}

/** The session status the panel answers with: the server's own answer type. */
export type HandsSessionStatus = ReturnType<HandSessions['status']>;

/** GET /api/hands/correction: the skeleton layers of a preset, with the server's correction choice. */
export interface HandsLayerStack {
  presetId: string;
  revision: string;
  registryRevision?: string;
  plugins: (HandsKey & { label: string; [field: string]: unknown })[];
  choice: CorrectionChoice | null;
  delivery?: string | null;
  running?: boolean;
  problem?: string | null;
}

/** GET /api/hands/postprocessing: the hand mesh layers of a preset, with the server's mesh choice. */
export interface HandsMeshStack {
  presetId: string;
  revision: string;
  registryRevision?: string;
  plugins: (HandsKey & { label: string; [field: string]: unknown })[];
  choice: MeshChoice | null;
  delivery?: unknown;
  problem?: string | null;
}

/** A skeleton layer or hand mesh layer the page names: its label and whether it can run. */
export interface HandsLayerInfo { label: string; ready: boolean }

/** A status-bar style badge: a tone and the text beside it. */
export interface HandsBadge { text: string; tone: string }
