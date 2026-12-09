// Line art of a generic tracked controller pair, drawn for this project: a front view of the face (thumbstick, two
// face buttons, a small menu or system button) and a side view of the handle (trigger, grip). One element per editor
// slot carries `data-input="<hand>.<slot>"`; ANCHORS give the point a callout's leader line ends on, in SVG units.
// Strokes use currentColor and the input colours come from the design system, so both themes work.

export const ART_WIDTH = 220, ART_HEIGHT = 330;

/** The colour group of each editor slot. */
export const SLOT_GROUP = Object.freeze({
  trigger: 'trigger', squeeze: 'grip', 'stick-vertical': 'stick', 'stick-horizontal': 'stick', 'stick-press': 'stick',
  'face-upper': 'face', 'face-lower': 'face', menu: 'system', system: 'system',
});

const r1 = (n) => Math.round(n * 10) / 10;

function geometry(hand) {
  // Drawn for the left hand; the right one is its mirror image.
  const x = (v) => (hand === 'left' ? v : ART_WIDTH - v);
  const stick = { x: x(136), y: 82, r: 21 };
  const upper = { x: x(74), y: 66, r: 13 }, lower = { x: x(92), y: 104, r: 13 };
  const small = { x: x(122), y: 124, r: 7 };
  return { x, stick, upper, lower, small };
}

/** Where each slot's leader line ends, per hand, in SVG units. */
export function controllerAnchors(hand) {
  const { x, stick, upper, lower, small } = geometry(hand);
  const outward = hand === 'left' ? -1 : 1;
  // Lines arrive from the callouts' side, so each ends on the near edge of its input.
  return {
    'stick-vertical': { x: stick.x, y: stick.y - stick.r },
    'stick-horizontal': { x: stick.x + outward * stick.r, y: stick.y },
    'stick-press': { x: stick.x + outward * 4, y: stick.y + 6 },
    'face-upper': { x: upper.x + outward * upper.r, y: upper.y },
    'face-lower': { x: lower.x + outward * lower.r, y: lower.y },
    [hand === 'left' ? 'menu' : 'system']: { x: small.x + outward * small.r, y: small.y },
    trigger: { x: x(41), y: 262 },
    squeeze: { x: x(103), y: 275 },
  };
}

const path = (hand, d) => {
  // Mirror a path drawn for the left hand by flipping its x coordinates.
  if (hand === 'left') return d;
  return d.replace(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g, (_m, a, b) => `${r1(ART_WIDTH - Number(a))} ${b}`);
};

/** The SVG markup of one controller. */
export function controllerArtSvg(hand) {
  const { stick, upper, lower, small } = geometry(hand);
  const faceUpper = hand === 'left' ? 'Y' : 'B', faceLower = hand === 'left' ? 'X' : 'A';
  const smallSlot = hand === 'left' ? 'menu' : 'system';
  const input = (slot, body) => `<g class="xrb-controller-input" data-input="${hand}.${slot}" data-group="${SLOT_GROUP[slot]}">${body}</g>`;
  const face = path(hand, 'M 46 42 C 66 14 150 10 176 40 C 196 62 194 108 168 128 C 152 140 140 146 134 166 L 130 186 L 74 186 L 70 164 C 66 146 54 136 44 122 C 26 98 28 64 46 42 Z');
  const ring = path(hand, 'M 60 50 C 84 30 146 28 166 52 C 180 70 178 104 156 118 C 132 132 86 130 64 114 C 44 98 42 66 60 50 Z');
  const side = path(hand, 'M 40 214 C 58 198 112 196 128 210 C 136 218 134 232 122 238 L 128 312 C 129 322 120 328 110 326 C 100 324 96 316 96 308 L 84 244 C 64 240 32 230 40 214 Z');
  const sideRing = path(hand, 'M 46 216 C 62 206 108 204 122 214');
  const trigger = path(hand, 'M 52 240 C 40 246 38 264 46 276 C 54 274 62 262 70 248 Z');
  const grip = path(hand, 'M 108 246 C 118 246 124 252 124 260 L 126 292 C 126 300 120 304 114 304 C 108 304 104 300 104 292 L 102 254 C 102 250 104 246 108 246 Z');
  const label = (b, text) => `<text x="${b.x}" y="${b.y + 4.5}" text-anchor="middle" class="xrb-controller-glyph">${text}</text>`;
  return `<svg class="xrb-controller-art" data-hand="${hand}" viewBox="0 0 ${ART_WIDTH} ${ART_HEIGHT}" width="${ART_WIDTH}" height="${ART_HEIGHT}" aria-hidden="true" focusable="false">
  <g class="xrb-controller-body"><path d="${face}"/><path class="xrb-controller-detail" d="${ring}"/>
    <path d="${side}"/><path class="xrb-controller-detail" d="${sideRing}"/></g>
  <g class="xrb-controller-stick">${input('stick-press', `<circle class="xrb-controller-shape" cx="${stick.x}" cy="${stick.y}" r="${stick.r}"/><circle class="xrb-controller-cap" cx="${stick.x}" cy="${stick.y}" r="${stick.r - 8}"/>`)}
    ${input('stick-vertical', `<path class="xrb-controller-mark" d="M ${stick.x} ${stick.y - stick.r - 3} v -6 M ${stick.x} ${stick.y + stick.r + 3} v 6"/>`)}
    ${input('stick-horizontal', `<path class="xrb-controller-mark" d="M ${stick.x - stick.r - 3} ${stick.y} h -6 M ${stick.x + stick.r + 3} ${stick.y} h 6"/>`)}</g>
  ${input('face-upper', `<circle class="xrb-controller-shape" cx="${upper.x}" cy="${upper.y}" r="${upper.r}"/>${label(upper, faceUpper)}`)}
  ${input('face-lower', `<circle class="xrb-controller-shape" cx="${lower.x}" cy="${lower.y}" r="${lower.r}"/>${label(lower, faceLower)}`)}
  ${input(smallSlot, `<circle class="xrb-controller-shape" cx="${small.x}" cy="${small.y}" r="${small.r}"/>${smallSlot === 'menu'
    ? `<path class="xrb-controller-mark" d="M ${small.x - 3} ${small.y - 1.5} h 6 M ${small.x - 3} ${small.y + 1.5} h 6"/>`
    : `<circle class="xrb-controller-mark" cx="${small.x}" cy="${small.y}" r="2.5"/>`}`)}
  ${input('trigger', `<path class="xrb-controller-shape" d="${trigger}"/>`)}
  ${input('squeeze', `<path class="xrb-controller-shape" d="${grip}"/>`)}
</svg>`;
}
