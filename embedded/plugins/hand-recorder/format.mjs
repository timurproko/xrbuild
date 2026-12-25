// Readable provider-publication format. No recorded profile is playback authority.
export const MAX_CLIP_BYTES = 512 * 1024 * 1024;
export const MAX_SAMPLES = 600000;
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const finite = n => typeof n === 'number' && Number.isFinite(n);
const text = s => typeof s === 'string' && s.length > 0 && s.length <= 160 && !/[\x00-\x1f]/.test(s);
const vec = v => Array.isArray(v) && v.length === 3 && v.every(finite);
// Equal to kMaxHandScore in native/host/src/host_channel.h: raw publications admit tracker scores up to it unchanged, so a
// captured sample must validate.
const MAX_HAND_SCORE = 1.25;
export function validFrame(f) {
  if (!f || f.type !== 2 || f.version !== 2 || !Number.isInteger(f.seq) || f.seq < 0 || f.seq > 0xffffffff || !finite(f.captureTimeMs) || f.captureTimeMs < 0 || !finite(f.hostTimeMs) || f.hostTimeMs < f.captureTimeMs || !finite(f.trackingHz) || f.trackingHz < 0 || f.trackingHz > 1000 || !f.capabilities || ['pinch','grab','palm'].some(k => typeof f.capabilities[k] !== 'boolean') || !Array.isArray(f.hands) || f.hands.length > 255) return false;
  const ids = new Set();
  for (const h of f.hands) {
    if (!h || !Number.isInteger(h.id) || h.id < -2147483648 || h.id > 2147483647 || ids.has(h.id) || ![-1,0,1].includes(h.handedness) || typeof h.grabbing !== 'boolean' || !Array.isArray(h.pinch) || h.pinch.length !== 4 || h.pinch.some(v => typeof v !== 'boolean') || !Array.isArray(h.keypoints) || h.keypoints.length !== 21 || !h.keypoints.every(vec) || !Array.isArray(h.scores) || h.scores.length !== 21 || h.scores.some(s => !finite(s) || s < 0 || s > MAX_HAND_SCORE) || !Array.isArray(h.pinchPositions) || h.pinchPositions.length !== 4 || !h.pinchPositions.every(vec) || !vec(h.grabPosition) || !Array.isArray(h.palm) || h.palm.length !== 4 || !h.palm.every(vec)) return false;
    ids.add(h.id);
  }
  return true;
}
export function validateHeader(doc) {
  if (!doc || doc.kind !== 'xrbuild-hand-session' || doc.version !== 2 || !UUID.test(doc.id) || doc.frameSpace !== 'panel-metres' || doc.axes !== 'x-right,y-up,z-viewer' || doc.processing !== 'provider-published' || doc.globalAdjustmentsApplied !== false || doc.clockDomain !== 'windows-qpc-ms' || !doc.source || !text(doc.source.owner) || !text(doc.source.id) || !text(doc.sessionId) || !text(doc.epoch)) throw new Error('Unsupported or invalid raw recording header');
  if ('profile' in doc || 'pipelineSnapshot' in doc) throw new Error('Raw recordings do not carry playback settings');
  return doc;
}
export function validateSample(sample, previous = null) {
  if (!sample || !Number.isSafeInteger(sample.sequence) || sample.sequence < 1 || !validFrame(sample.frame) || sample.captureTimeMs !== sample.frame.captureTimeMs || sample.publishTimeMs !== sample.frame.hostTimeMs || previous && (sample.sequence <= previous.sequence || sample.captureTimeMs < previous.captureTimeMs || sample.publishTimeMs < previous.publishTimeMs)) throw new Error('Invalid or out-of-order raw observation');
  return sample;
}
export function validateRecording(doc) {
  validateHeader(doc);
  if (!Array.isArray(doc.samples) || !doc.samples.length || doc.samples.length > MAX_SAMPLES) throw new Error('Recording has no usable samples or exceeds its bound');
  let previous = null;
  for (const sample of doc.samples) { validateSample(sample, previous); previous = sample; }
  return doc;
}
/** JSON.stringify loses native -0. This formatter keeps every finite number's round-trip value. */
export function rawJSON(value) {
  const stack = new Set();
  const encode = (item, depth) => {
    if (depth > 32) throw new Error('Raw JSON exceeds its nesting bound');
    if (typeof item === 'number') { if (!Number.isFinite(item)) throw new Error('Raw JSON needs finite numbers'); return Object.is(item, -0) ? '-0' : JSON.stringify(item); }
    if (item === null || typeof item === 'string' || typeof item === 'boolean') return JSON.stringify(item);
    if (!item || typeof item !== 'object' || stack.has(item) || !Array.isArray(item) && Object.getPrototypeOf(item) !== Object.prototype) throw new Error('Unsupported or cyclic raw JSON value');
    stack.add(item);
    const indent = '  '.repeat(depth), next = indent + '  ';
    const parts = Array.isArray(item) ? item.map(value => encode(value, depth + 1)) : Object.entries(item).map(([key, value]) => JSON.stringify(key) + ': ' + encode(value, depth + 1));
    stack.delete(item);
    const [left, right] = Array.isArray(item) ? ['[', ']'] : ['{', '}'];
    return parts.length ? left + '\n' + next + parts.join(',\n' + next) + '\n' + indent + right : left + right;
  };
  return encode(value, 0);
}
export function clipLimit(value = 120) {
  if (!Number.isInteger(value) || value < 5 || value > 600) throw new Error('Max clip duration must be an integer from 5 to 600 seconds');
  return value;
}
