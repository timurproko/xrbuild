import type { HandAppearance, HandDrawing, HandProfile } from '@app/runtime/core';
import type { HandAvailabilityProvider, HandProviderKey } from './hand-availability.ts';

export type { HandProviderKey } from './hand-availability.ts';

export interface HandsProvider extends HandAvailabilityProvider {
  aliases: string[];
  runtimeName?: string;
  version?: string;
  runtimeState?: unknown;
}

export interface HandsRunContext {
  projectId: string;
  projectName: string;
  presetId: string;
  presetName: string;
}

export type HandsDeliveryState = 'failed' | 'pending' | 'applied' | 'saved';

export interface HandsPageSnapshot {
  providers: HandsProvider[];
  selected: HandProviderKey | null;
  registryRevision: string;
  revision: string;
  presetId: string;
  presetProblem: string | null;
  choiceRequired: boolean;
  applies: 'runtime' | 'next-launch';
  runtime: boolean;
  runningApp: HandsRunContext | null;
  handState: string | null;
  drawing: HandDrawing | null;
  profile: HandProfile;
  appearanceDefaults: HandAppearance;
  delivery: string;
  deliveryState: HandsDeliveryState;
  targets: Array<{ target: 'App' | 'Hands'; delivery: string; state: 'failed' | 'pending' | 'applied' }>;
}

export interface HandsApplyResponse {
  presetId: string;
  revision: string;
  profile: HandProfile;
  delivery: string;
  deliveryState: HandsDeliveryState;
  targets: HandsPageSnapshot['targets'];
}

export interface HandLayerSnapshot {
  presetId: string;
  revision: string;
  registryRevision: string;
  plugins: Array<Record<string, unknown>>;
  choice?: Record<string, unknown>;
  delivery?: Record<string, unknown> | null;
  [field: string]: unknown;
}

export interface HandLayerDisplay {
  label: string;
  ready: boolean;
}

export interface HandLayerActivity {
  text: string;
  tone: string;
}

export interface HandProfileReadout {
  noiseMm?: number | null;
  jitterMm?: number | null;
  lagMm?: number | null;
}
