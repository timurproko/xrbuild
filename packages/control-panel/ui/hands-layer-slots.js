// The skeleton layers' places and the one-module view of the saved stack that each card edits. Pure, so node tests read it.
const CONSTRAINTS = 'core/constraints';
export const keyOf = p => p ? `${p.owner}/${p.id}` : '';
/** A skeleton layer's place: the Constraints layer after the filters. A card edits the layer of its own place. */
export const slotOf = key => key === CONSTRAINTS ? 'constraints' : 'smoothing';
export const SLOT_DEFAULT = { smoothing: { owner: 'core', id: 'experimental-refiner' }, constraints: { owner: 'core', id: 'constraints' } };
/**
 * Each place's skeleton colour in the Hands preview, a viewer preference kept per browser under `layerColorKey(place)`. The
 * defaults differ from each other and from the preset's blue skeleton, so every skeleton drawn at once can be told apart.
 */
export const LAYER_COLORS = { smoothing: '#fb923c', constraints: '#c084fc' };
export const layerColorKey = slot => `xrb.hands.layerColor.${slot}`;

/**
 * The saved stack (an ordered list of layers) seen as the one-module choice a card edits: the layer of this place, and the
 * modules that can take it. Delivery names the layers the run was told to apply, so a card is "applied" by its own entry.
 */
export function projectSlot(data, slot) {
  const layer = data.choice?.layers?.find(l => slotOf(keyOf(l.key)) === slot) ?? null;
  const delivery = data.delivery && { ...data.delivery, owner: null, id: null, ...(layer && data.delivery.layers?.includes(keyOf(layer.key)) ? { owner: layer.key.owner, id: layer.key.id } : {}) };
  return { ...data, plugins: data.plugins.filter(p => slotOf(keyOf(p)) === slot),
    choice: { version: 1, selected: layer?.key ?? null, ...(layer ? { enabled: layer.enabled } : {}), settings: { ...data.choice?.stored, ...(layer?.settings ? { [keyOf(layer.key)]: layer.settings } : {}) } }, delivery };
}

