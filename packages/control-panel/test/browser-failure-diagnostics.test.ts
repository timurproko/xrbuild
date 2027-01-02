import assert from 'node:assert/strict';
import { test } from 'node:test';
import { observeBrowserFailure } from './browser-failure-diagnostics.ts';

// Intent: a command that runs out of time leaves a trace that tells a stalled test process from a page that did not answer.
test('the failure trace records the last reply, a timed-out command and the test process stalls around it', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let clock = 0;
  const trace = observeBrowserFailure(() => clock);
  const sample = (ms: number) => { clock += ms; t.mock.timers.tick(100); };
  sample(100);
  trace.sent(1, 'Runtime.evaluate', { expression: "window.layout.go(\n  'card')", awaitPromise: true });
  trace.sent(2, 'Page.captureScreenshot', {});
  trace.sent(3, 'Runtime.evaluate', { expression: 'fetch("http://127.0.0.1:9/api?token=x")' });
  trace.sent(4, 'Runtime.evaluate', { expression: 'fetch("http://127.0.0.1:9/api?token=x")' }, 3);
  clock = 150;
  trace.replied(2);
  sample(10050);
  trace.timedOut(1, 'Runtime.evaluate', { expression: "window.layout.go(\n  'card')" }, 10000);
  clock += 2;
  trace.replied(1);
  trace.close();
  sample(5000);

  const { commands, testEventLoop } = trace.snapshot('', null, null);
  assert.deepEqual(commands, {
    lastReply: { method: 'Page.captureScreenshot', expression: null, sentMs: 100, repliedMs: 150 },
    timedOut: [{ method: 'Runtime.evaluate', expression: "window.layout.go( 'card')", sentMs: 100, timeoutMs: 10000, timedOutMs: 10200, lateReplyMs: 10202 }],
    inFlight: [{ method: 'Runtime.evaluate', expression: 'fetch("[URL omitted]")', sentMs: 100 }],
  });
  assert.deepEqual(testEventLoop, { sampleMs: 100, longestLateMs: 10000, stalls: [{ endedMs: 10200, lateMs: 10000 }], dropped: 0 });
});
