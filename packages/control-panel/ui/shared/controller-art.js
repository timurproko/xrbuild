// Owner-approved adaptation of public controller reference art; provenance and restricted terms accompany the SVG.
// Inline each hand so the shared editor's hover/focus/click delegation reaches its input paths.
export const ART_WIDTH = 342, ART_HEIGHT = 480;

export const SLOT_GROUP = Object.freeze({
  trigger: 'trigger', squeeze: 'grip', 'stick-vertical': 'stick', 'stick-horizontal': 'stick', 'stick-press': 'stick',
  'face-upper': 'face', 'face-lower': 'face', menu: 'system', system: 'system',
});

const response = await fetch('/shared/controller-reference-derived.svg');
if (!response.ok) throw new Error(`Controller reference asset: HTTP ${response.status}`);
const reference = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
if (reference.querySelector('parsererror')) throw new Error('Invalid controller reference SVG');
const hands = Object.fromEntries(['left', 'right'].map(hand => {
  const group = reference.querySelector(`[data-controller-hand="${hand}"]`);
  if (!group) throw new Error(`Controller reference asset is missing ${hand}`);
  return [hand, new XMLSerializer().serializeToString(group)];
}));
let instance = 0;

/** Stable per-group row ordering, based on the displayed reference positions. */
export function controllerAnchors(hand) {
  const left = hand === 'left';
  const stick = { x: left ? 174 : 171, y: 51 };
  return {
    'stick-vertical': { ...stick, y: stick.y - 2 },
    'stick-horizontal': { ...stick, y: stick.y - 1 },
    'stick-press': stick,
    'face-upper': { x: left ? 221 : 123, y: 88 },
    'face-lower': { x: left ? 159 : 184, y: 116 },
    [left ? 'menu' : 'system']: { x: left ? 119 : 223, y: 113 },
    trigger: { x: left ? 319 : 23, y: 143 },
    squeeze: { x: left ? 165 : 177, y: 260 },
  };
}

/** Both hands use their own extracted paths; no mirrored/reconstructed button lettering. */
export function controllerArtSvg(hand) {
  if (!hands[hand]) throw new Error('Unknown controller hand');
  const viewX = hand === 'left' ? 42 : 419;
  const body = hands[hand].replaceAll(`ref-${hand}-`, `ref-${hand}-${++instance}-`);
  return `<svg class="xrb-controller-art" data-hand="${hand}" data-reference-asset="controller-reference-derived.svg" viewBox="${viewX} 40 ${ART_WIDTH} ${ART_HEIGHT}" width="${ART_WIDTH}" height="${ART_HEIGHT}" aria-hidden="true" focusable="false">${body}</svg>`;
}
