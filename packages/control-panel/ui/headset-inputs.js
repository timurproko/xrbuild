// A headset build's declared inputs (`headset` in app.json): hands and controllers, each on unless stored as false,
// and the hand ray (far pointing with a tracked hand), off unless stored as true; and how controllers are drawn
// (controllerModels: realistic unless stored as simple or off).

export const HEADSET_INPUT_KEYS = ['hands', 'controllers', 'handRay'];
export const CONTROLLER_MODEL_MODES = ['realistic', 'simple', 'off'];
export const CONTROLLER_MODEL_LABELS = { realistic: 'Realistic', simple: 'Simple ray', off: 'Off' };

/** @returns {{ hands: boolean, controllers: boolean, handRay: boolean, controllerModels: 'realistic' | 'simple' | 'off' }} */
export const headsetInputs = (manifest) => ({
  hands: manifest?.headset?.hands !== false,
  controllers: manifest?.headset?.controllers !== false,
  handRay: manifest?.headset?.handRay === true,
  controllerModels: CONTROLLER_MODEL_MODES.includes(manifest?.headset?.controllerModels) ? manifest.headset.controllerModels : 'realistic',
});

/** The manifest with one headset input set; its default (hands, controllers on; hand ray off) removes the field. */
export function withHeadsetInput(manifest, key, on) {
  if (!HEADSET_INPUT_KEYS.includes(key)) throw new Error('Invalid headset input');
  const headset = { ...manifest.headset };
  const defaultOn = key !== 'handRay';
  if (on === defaultOn) delete headset[key];
  else headset[key] = on;
  const next = { ...manifest, headset };
  if (!Object.keys(headset).length) delete next.headset;
  return next;
}

/** The manifest with the controller-model mode set; the default (realistic) removes the field. */
export function withControllerModels(manifest, mode) {
  if (!CONTROLLER_MODEL_MODES.includes(mode)) throw new Error('Invalid controller models');
  const headset = { ...manifest.headset };
  if (mode === 'realistic') delete headset.controllerModels;
  else headset.controllerModels = mode;
  const next = { ...manifest, headset };
  if (!Object.keys(headset).length) delete next.headset;
  return next;
}

/** Existing build choices become Custom run values without rewriting or losing any saved choice. */
export function headsetRunValues(manifest) {
  const headset = headsetInputs(manifest);
  return { display: 'desktop', monitor: 0, inputs: [...(headset.hands ? ['hand'] : []), ...(headset.controllers ? ['controller'] : [])],
    fullscreen: false, flat: false, headset };
}
