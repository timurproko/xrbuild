// A headset build's declared inputs (`headset` in app.json): hands and controllers, each on unless stored as false,
// and the hand ray (far pointing with a tracked hand), off unless stored as true.

export const HEADSET_INPUT_KEYS = ['hands', 'controllers', 'handRay'];

/** @returns {{ hands: boolean, controllers: boolean, handRay: boolean }} */
export const headsetInputs = (manifest) => ({
  hands: manifest?.headset?.hands !== false,
  controllers: manifest?.headset?.controllers !== false,
  handRay: manifest?.headset?.handRay === true,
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
