// A Hands take as the Recorder's skeleton route answers it (the hand-recorder plugin's frame-table.mjs): the take's frame table
// as little-endian arrays in base64. Only hands that are present are stored, 21 joints each, and an invalid joint is NaN.
const base64 = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64');
const ARRAYS = ['times', 'offsets', 'ids', 'joints'];

/** The whole answer for take `id`. `frames` lists, for each frame, how many of its 21 joints each hand present reports valid. */
export function handTable(id, durationMs, frames) {
  const hands = frames.flat(), joints = new Float32Array(hands.length * 63).fill(NaN), offsets = [0];
  hands.forEach((valid, hand) => joints.fill(0.25, hand * 63, hand * 63 + valid * 3));
  for (const frame of frames) offsets.push(offsets.at(-1) + frame.length);
  return { id, durationMs, bones: [], count: frames.length, entries: hands.length, view: null,
    times: base64(Float64Array.from(frames, (_, i) => i * 16)), offsets: base64(Uint32Array.from(offsets)), ids: base64(new Uint32Array(hands.length)), joints: base64(joints) };
}

/** The same table as the route answers a large take: its shape first, then part `index` of its arrays' bytes, `size` at a time. */
export function batchedTable(table, size, build = 'build-1') {
  const { times, offsets, ids, joints, ...shape } = table, arrays = ARRAYS.map(name => Buffer.from(table[name], 'base64')), bytes = Buffer.concat(arrays);
  return {
    first: { ...shape, batched: { build, parts: Math.max(1, Math.ceil(bytes.length / size)), partBytes: size }, sizes: arrays.map(array => array.length) },
    part: index => ({ id: table.id, build, part: index, data: bytes.subarray(index * size, (index + 1) * size).toString('base64') }),
  };
}
