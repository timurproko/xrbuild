// A headset build's declared inputs (`headset` in app.json): hands and controllers, each on unless stored as false,
// and the hand ray (far pointing with a tracked hand), off unless stored as true; and how controllers are drawn
// (controllerModels: realistic unless stored as simple or off).

export const HEADSET_INPUT_KEYS = ['hands', 'controllers', 'handRay'] as const;
export type HeadsetInputKey = typeof HEADSET_INPUT_KEYS[number];
export const CONTROLLER_MODEL_MODES = ['off', 'realistic', 'simple'] as const;
export type ControllerModelMode = typeof CONTROLLER_MODEL_MODES[number];
export const CONTROLLER_MODEL_LABELS: Readonly<Record<ControllerModelMode, string>> = { realistic: 'Realistic', simple: 'Simple ray', off: 'Off' };

/** The `headset` block of an app manifest, as stored: each field optional, an absent one keeps its default. */
export interface HeadsetManifest { headset?: { hands?: boolean; controllers?: boolean; handRay?: boolean; controllerModels?: ControllerModelMode } }
export interface HeadsetInputs { hands: boolean; controllers: boolean; handRay: boolean; controllerModels: ControllerModelMode }

export const headsetInputs = (manifest: HeadsetManifest | null | undefined): HeadsetInputs => ({
  hands: manifest?.headset?.hands !== false,
  controllers: manifest?.headset?.controllers !== false,
  handRay: manifest?.headset?.handRay === true,
  controllerModels: isControllerModelMode(manifest?.headset?.controllerModels) ? manifest.headset.controllerModels : 'realistic',
});

const isControllerModelMode = (value: unknown): value is ControllerModelMode => (CONTROLLER_MODEL_MODES as readonly unknown[]).includes(value);

/** The manifest with one headset input set; its default (hands, controllers on; hand ray off) removes the field. */
export function withHeadsetInput<M extends HeadsetManifest>(manifest: M, key: HeadsetInputKey, on: boolean): M {
  if (!(HEADSET_INPUT_KEYS as readonly string[]).includes(key)) throw new Error('Invalid headset input');
  const headset: NonNullable<HeadsetManifest['headset']> = { ...manifest.headset };
  const defaultOn = key !== 'handRay';
  if (on === defaultOn) delete headset[key];
  else headset[key] = on;
  const next: M = { ...manifest, headset };
  if (!Object.keys(headset).length) delete next.headset;
  return next;
}

/** The manifest with the controller-model mode set; the default (realistic) removes the field. */
export function withControllerModels<M extends HeadsetManifest>(manifest: M, mode: ControllerModelMode): M {
  if (!isControllerModelMode(mode)) throw new Error('Invalid controller models');
  const headset: NonNullable<HeadsetManifest['headset']> = { ...manifest.headset };
  if (mode === 'realistic') delete headset.controllerModels;
  else headset.controllerModels = mode;
  const next: M = { ...manifest, headset };
  if (!Object.keys(headset).length) delete next.headset;
  return next;
}

/** What stops a Headset Run on its Hands preset, as the panel worded it for that failure (a deleted preset and a damaged library need different repairs), or null. */
export const handsProblem = (settingsView: { problems?: ReadonlyArray<{ field?: string; message?: string }> } | null | undefined): string | null =>
  settingsView?.problems?.find(problem => problem.field === 'hand')?.message ?? null;
