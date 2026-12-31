import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XrFrameTimes } from '../src/xr-frame-times.ts';

// XR2-963: the page counts the time between its XR frames and sends the counts once a second.
test('the page counts each frame interval in a 0.5 ms bin and reports once a second with the session refresh rate', () => {
  const times = new XrFrameTimes();
  let now = 1000;
  assert.equal(times.frame(now, 90), 'frames:1:90:', 'the first frame has no interval and sends the first report');
  for (let i = 0; i < 90; i++) { now += 11.1; assert.equal(times.frame(now, 90), null, 'no report inside a second'); }
  now += 22.7;
  assert.equal(times.frame(now, 90), 'frames:2:90:22x90,45x1');
  now += 150;
  assert.equal(times.frame(now, 90), null);
  times.gap();
  now += 5000;
  assert.equal(times.frame(now, undefined), 'frames:3:0:22x90,45x1,200x1', 'a gap adds no interval, a frame of 150 ms is in the overflow bin and a missing rate is sent as 0');
});
