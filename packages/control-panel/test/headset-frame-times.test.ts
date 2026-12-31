import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { ManualHeadsetStartup, type HeadsetReadiness } from '../src/headset-startup.ts';

// XR2-963: the Headset VR and MR test reads the page's XR frame-time histogram from the run state.
test('a drawn page\'s frame histogram reaches the run state, and an undrawn or malformed one does not', () => {
  const origin = 'http://localhost:4321', seen: HeadsetReadiness[] = [];
  const startup = new ManualHeadsetStartup(`${origin}/app?app-headset-entry=manual`, status => seen.push(status), () => {});
  const id = randomUUID(), report = (stage: string) => startup.receive(origin, { token: startup.token, document: id, stage });
  try {
    assert.equal(report('loaded'), 204);
    assert.equal(report('session'), 204);
    assert.equal(report('frame'), 204);
    assert.equal(report('frames:7:90:22x800,23x150,45x20'), 204);
    assert.deepEqual(seen.at(-1)?.frames, { seq: 7, frameRate: 90, bins: [[22, 800], [23, 150], [45, 20]] });
    assert.equal(report('frames:8:0:201x1'), 204);
    assert.equal(seen.at(-1)?.frames?.seq, 7, 'a bin past the overflow bin is refused');
    assert.equal(report('frames:9:90:22xabc'), 404);
    assert.equal(report('exited'), 204);
    assert.equal(seen.at(-1)?.frames, undefined);
  } finally { startup.revoke(); }
});
