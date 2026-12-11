// Authored controller diagram: one oblique view per hand, with an uninterrupted shell and angled handle.
// Geometry is constructed here, not imported or traced from an image. The right-hand geometry is an exact mirror;
// its button letters remain upright. Each input retains its editor slot and the shared theme/hover colours.

export const ART_WIDTH = 240, ART_HEIGHT = 352;

/** The colour group of each editor slot. */
export const SLOT_GROUP = Object.freeze({
  trigger: 'trigger', squeeze: 'grip', 'stick-vertical': 'stick', 'stick-horizontal': 'stick', 'stick-press': 'stick',
  'face-upper': 'face', 'face-lower': 'face', menu: 'system', system: 'system',
});

// One coordinate system for the face, shell and handle. The raised stick and elliptical button caps share the
// face plate's oblique angle; the trigger emerges below its front lip and the grip sits on the handle's side.
const STICK = { x: 112, y: 42 }, UPPER = { x: 158, y: 73 }, LOWER = { x: 120, y: 99 }, SMALL = { x: 81, y: 100 };
const mirroredX = (hand, x) => hand === 'left' ? x : ART_WIDTH - x;

/** Stable input locations in SVG units, also used to order rows within their colour group. */
export function controllerAnchors(hand) {
  const point = (x, y) => ({ x: mirroredX(hand, x), y });
  return {
    'stick-vertical': point(STICK.x, 15),
    'stick-horizontal': point(85, 39),
    'stick-press': point(STICK.x, STICK.y),
    'face-upper': point(UPPER.x, UPPER.y),
    'face-lower': point(LOWER.x, LOWER.y),
    [hand === 'left' ? 'menu' : 'system']: point(SMALL.x, SMALL.y),
    trigger: point(220, 121),
    squeeze: point(136, 197),
  };
}

/** Original SVG markup; paths are shared by both hands rather than maintaining two approximate silhouettes. */
export function controllerArtSvg(hand) {
  const right = hand === 'right', smallSlot = right ? 'system' : 'menu';
  const input = (slot, body) => `<g class="xrb-controller-input" data-input="${hand}.${slot}" data-group="${SLOT_GROUP[slot]}">${body}</g>`;
  const ellipse = (cx, cy, rx, ry, className) => `<ellipse class="${className}" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(-35 ${cx} ${cy})"/>`;
  const glyph = ({ x, y }, text) => `<text class="xrb-controller-glyph" x="${x}" y="${y + 4.5}" text-anchor="middle"${right ? ` transform="translate(${2 * x} 0) scale(-1 1)"` : ''}>${text}</text>`;

  const handle = 'M 77 119 C 68 151 43 208 29 251 C 16 288 16 314 35 331 C 49 344 71 345 86 331 C 108 311 125 265 137 224 L 168 143 C 140 123 106 116 77 119 Z';
  const trigger = 'M 211 83 C 224 94 231 111 228 128 C 222 139 211 143 201 138 L 203 124 C 212 111 216 96 211 83 Z';
  const grip = 'M 128 175 C 140 171 152 170 158 175 C 164 182 158 199 153 209 C 150 218 138 223 124 220 C 110 218 103 211 105 201 C 107 189 116 180 128 175 Z';

  return `<svg class="xrb-controller-art" data-hand="${hand}" viewBox="0 0 ${ART_WIDTH} ${ART_HEIGHT}" width="${ART_WIDTH}" height="${ART_HEIGHT}" aria-hidden="true" focusable="false">
  <g${right ? ` transform="translate(${ART_WIDTH} 0) scale(-1 1)"` : ''}>
    <g class="xrb-controller-body">
      <path d="${handle}"/>
      <path class="xrb-controller-detail" d="M 68 158 C 50 207 30 261 26 291 C 24 309 30 323 43 331"/>
      <path d="M 41 98 A 98 63 0 1 0 237 98 A 98 63 0 1 0 41 98 Z" transform="rotate(-35 139 98)"/>
    </g>
    ${input('trigger', `<path class="xrb-controller-shape" d="${trigger}"/>`)}
    <g class="xrb-controller-body">
      <path d="M 43 86 A 96 61 0 1 0 235 86 A 96 61 0 1 0 43 86 Z" transform="rotate(-35 139 86)"/>
      <path class="xrb-controller-detail" d="M 51 86 A 88 53 0 1 0 227 86 A 88 53 0 1 0 51 86 Z" transform="rotate(-35 139 86)"/>
    </g>
    <g class="xrb-controller-stick">
      ${input('stick-press', `${ellipse(115, 53, 21, 13, 'xrb-controller-shape')}<path class="xrb-controller-shape" d="M 103 43 L 104 53 C 109 58 122 54 125 48 L 121 37 Z"/>${ellipse(STICK.x, STICK.y, 19, 12, 'xrb-controller-cap')}`)}
      ${input('stick-vertical', '<path class="xrb-controller-mark" d="M 112 19 L 112 13 M 118 68 L 118 74"/>')}
      ${input('stick-horizontal', '<path class="xrb-controller-mark" d="M 86 44 L 80 47 M 140 29 L 146 26"/>')}
    </g>
    ${input('face-upper', `${ellipse(UPPER.x, UPPER.y, 15, 11, 'xrb-controller-shape')}${glyph(UPPER, right ? 'B' : 'Y')}`)}
    ${input('face-lower', `${ellipse(LOWER.x, LOWER.y, 15, 11, 'xrb-controller-shape')}${glyph(LOWER, right ? 'A' : 'X')}`)}
    ${input(smallSlot, `${ellipse(SMALL.x, SMALL.y, 10, 7, 'xrb-controller-shape')}${right
      ? `<circle class="xrb-controller-mark" cx="${SMALL.x}" cy="${SMALL.y}" r="3"/>`
      : `<path class="xrb-controller-mark" d="M 77 98 H 85 M 77 102 H 85"/>`}`)}
    ${input('squeeze', `<path class="xrb-controller-shape" d="${grip}"/>`)}
  </g>
</svg>`;
}
