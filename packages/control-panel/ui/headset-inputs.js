// A headset build's declared inputs (`headset` in app.json): hands and controllers, each on unless stored as false.

/** @returns {{ hands: boolean, controllers: boolean }} */
export const headsetInputs = (manifest) => ({ hands: manifest?.headset?.hands !== false, controllers: manifest?.headset?.controllers !== false });

/** The manifest with one headset input on (the field removed, the default) or off (stored as false). */
export function withHeadsetInput(manifest, key, on) {
  if (key !== 'hands' && key !== 'controllers') throw new Error('Invalid headset input');
  const headset = { ...manifest.headset };
  if (on) delete headset[key];
  else headset[key] = false;
  const next = { ...manifest, headset };
  if (!Object.keys(headset).length) delete next.headset;
  return next;
}
