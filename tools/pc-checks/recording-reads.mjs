export const unanswered = status => !status || status >= 500 || [408, 425, 429].includes(status);

export async function media(port, route, signal, headers) {
  const response = await fetch(`http://127.0.0.1:${port}${route}`, { signal, headers });
  if (!response.ok) throw Object.assign(new Error(`Read answered ${response.status}`), { status: response.status });
  return { status: response.status, type: response.headers.get('content-type'), bytes: Buffer.from(await response.arrayBuffer()) };
}

const JOINTS = 21, ARRAYS = ['times', 'offsets', 'ids', 'joints'];
const INVALID = 'Invalid hand frames';
const invalid = () => new Error(INVALID);
const size = value => Number.isSafeInteger(value) && value >= 0;

/**
 * A Hands take read back as the Recordings viewer reads it: the Recorder's skeleton route answers the take's frame table
 * whole, or describes a large one and sends its arrays part after part. `call(method, route, body)` asks the panel. Resolves
 * to the take's length, its frames, the hands seen in them and the share of those hands' joints that were valid (null with
 * no hand seen). An answer that never came resolves to `{ unread }`, so the result is missing; a take the Recorder would not
 * open, or whose frames do not hold together, to `{ broken }`. Either names the reason.
 */
export async function readHandsTake(call, recorder, id) {
  const request = body => call('POST', `${recorder}skeleton`, body).catch(error => { throw Object.assign(error, { asked: true }); });
  let answer = null;
  try {
    answer = await request({ id });
    if (answer?.id !== id || !Number.isFinite(answer.durationMs)) throw invalid();
    const tracks = answer.batched ? await receive(request, id, answer) : (Array.isArray(answer.tracks) ? answer.tracks : [answer])
      .map(track => ({ count: track?.count, entries: track?.entries, arrays: ARRAYS.map(name => typeof track?.[name] === 'string' ? Buffer.from(track[name], 'base64') : null) }));
    if (!tracks.length) throw invalid();
    let frames = 0, hands = 0, valid = 0;
    for (const track of tracks) { const counted = count(track); frames += counted.frames; hands += counted.hands; valid += counted.valid; }
    return { durationMs: answer.durationMs, frames, hands, validJoints: hands ? Math.round(100 * valid / (hands * JOINTS)) : null };
  } catch (error) {
    // The Recorder ends a transfer with its last part; one left part way is given up so its table is let go.
    if (answer?.batched?.build) await request({ id, build: answer.batched.build, release: true }).catch(() => {});
    if (!error.asked) return { broken: INVALID };
    return unanswered(error.status) ? { unread: error.message } : { broken: error.message };
  }
}

/** The arrays of a large take, asked for part after part: each track's times, offsets, ids and joints, in that order. */
async function receive(request, id, answer) {
  const { build, parts } = answer.batched, shapes = Array.isArray(answer.tracks) ? answer.tracks : [answer];
  if (!Number.isSafeInteger(parts) || parts < 1 || !shapes.every(shape => Array.isArray(shape?.sizes) && shape.sizes.length === ARRAYS.length && shape.sizes.every(size))) throw invalid();
  const chunks = [];
  for (let part = 0; part < parts; part++) {
    const reply = await request({ id, build, part });
    if (reply?.part !== part || reply.build !== build || typeof reply.data !== 'string') throw invalid();
    chunks.push(Buffer.from(reply.data, 'base64'));
  }
  const bytes = Buffer.concat(chunks);
  if (bytes.length !== shapes.reduce((sum, shape) => sum + shape.sizes.reduce((a, b) => a + b, 0), 0)) throw invalid();
  let at = 0;
  return shapes.map(shape => ({ count: shape.count, entries: shape.entries, arrays: shape.sizes.map(length => bytes.subarray(at, at += length)) }));
}

/**
 * One track's frames, hands and valid joints. Frame `i` owns hands `offsets[i]` up to `offsets[i + 1]`; each hand is 21 joints
 * of x, y, z as little-endian float32, and a joint the page reported invalid is NaN. Times are float64 and ids uint32.
 */
function count({ count: frames, entries: hands, arrays }) {
  const [times, offsets, ids, joints] = arrays;
  if (!size(frames) || !size(hands) || !arrays.every(Boolean) || times.length !== frames * 8 || offsets.length !== (frames + 1) * 4 || ids.length !== hands * 4 || joints.length !== hands * JOINTS * 12) throw invalid();
  for (let i = 0; i < frames; i++) if (offsets.readUInt32LE(i * 4 + 4) < offsets.readUInt32LE(i * 4)) throw invalid();
  if (offsets.readUInt32LE(0) !== 0 || offsets.readUInt32LE(frames * 4) !== hands) throw invalid();
  let valid = 0;
  for (let joint = 0; joint < hands * JOINTS; joint++) if (!Number.isNaN(joints.readFloatLE(joint * 12))) valid++;
  return { frames, hands, valid };
}
