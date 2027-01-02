import { NO, YES } from './answers.mjs';

// The runtime's live Pointer marker adds these fields to its diagnostic frame. Counters survive a short button press.
function decode(value) {
  if (!value) return null;
  const [hands, controllers, models, handRays, controllerRays, hHit, cHit, hDot, cDot, hTip, cTip, rayColor, dotColor, style, scale, motion, touch, pinch] = value.split(',');
  return { hands: +hands, controllers: +controllers, models: +models, handRays: +handRays, controllerRays: +controllerRays,
    hHit: hHit === '1', cHit: cHit === '1', hDot: hDot === '1', cDot: cDot === '1', hTip: +hTip, cTip: +cTip,
    rayColor, dotColor, style, scale: +scale, motion: +motion, touch: +touch, pinch: +pinch };
}

const whileHolding = read => state => state.controllers ? read(state) : null;
const whileUsingHands = read => state => state.hands ? read(state) : null;
const aimed = (hit, read) => state => state[hit] ? read(state) : null;
const duringChange = (counter, whileUsing) => (state, baseline) => baseline && whileUsing(state) ? state[counter] > baseline[counter] : null;
const tip = (hit, dot, gap) => aimed(hit, state => !state[dot] ? false : state[gap] < 0 ? null : state[gap] <= 5);

export const LIVE_EVIDENCE = {
  'Models in hands': state => state.models >= 2,
  'Model buttons': duringChange('motion', state => state.controllers > 0),
  'Waist aim': aimed('cHit', state => state.cDot && state.style === 'dot'),
  'Chest aim': aimed('cHit', state => state.cDot && state.style === 'dot'),
  'Eye aim': aimed('cHit', state => state.cDot && state.style === 'dot'),
  'Pointer start': state => state.models >= 2 && state.controllerRays >= 2,
  'Controller Off': whileHolding(state => state.models === 0),
  'Controller On': whileHolding(state => state.models > 0),
  'Ray pointer Hands': whileHolding(state => state.controllerRays === 0),
  'Hand rays': state => state.handRays >= 2,
  'Hand ray dot on tip': tip('hHit', 'hDot', 'hTip'),
  'Ray pointer Controllers': whileUsingHands(state => state.handRays === 0),
  'Hand dot pinch': duringChange('pinch', state => state.hands > 0),
  'Ray pointer both': whileUsingHands(state => state.handRays > 0),
  'Dot Controllers': aimed('hHit', state => !state.hDot),
  'Dot Hands': aimed('hHit', state => state.hDot),
  'Controller without dot': aimed('cHit', state => state.controllerRays > 0 && !state.cDot),
  'Dot both': aimed('cHit', state => state.cDot),
  'Controller ray dot on tip': tip('cHit', 'cDot', 'cTip'),
  'Ray Colour red': state => state.rayColor === '-' ? null : state.rayColor === 'ff3b30',
  'Dot Style Ring': state => state.style === '-' ? null : state.style === 'ring',
  'Dot Scale 3': state => state.scale === 0 ? null : state.scale === 300,
  'Dot Colour yellow': state => state.dotColor === '-' ? null : state.dotColor === 'ffd60a',
  'Ray pointer None': state => state.controllers + state.hands ? state.controllerRays + state.handRays === 0 : null,
  'Dot None': state => state.hHit || state.cHit ? !state.hDot && !state.cDot : null,
  'Controllers only': state => state.models >= 2 && state.controllerRays >= 2,
  'Hands added': duringChange('touch', state => state.hands > 0),
  'Picked up': state => state.models >= 2 && state.controllerRays >= 2,
  'Controllers removed': state => state.models === 0 && state.controllerRays === 0,
  'Controllers back': state => state.models > 0 && state.controllerRays > 0,
};

export function judgeLiveAnswer(label, answer, baseline, heads) {
  if (answer !== YES && answer !== NO) return { state: 'unconfirmed' };
  const before = decode(baseline?.livePointer), read = LIVE_EVIDENCE[label];
  const readings = heads.filter(head => head.diagnostic && head.diagnostic !== baseline?.diagnostic)
    .map(head => decode(head.livePointer)).filter(Boolean).map(frame => read(frame, before));
  const expectedSeen = readings.includes(true);
  if (!expectedSeen && !readings.includes(false)) return { state: 'unconfirmed', answer };
  return { state: expectedSeen === (answer === YES) ? 'confirmed' : 'wrong', answer, expectedSeen };
}
