import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { finishRecordedInputFixture } from './recorded-input-fixture-cleanup.ts';

test('streamed command rejection is reported only after later native/server cleanup runs', async () => {
  const server = http.createServer((_req, res) => res.end('fixture'));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const address = server.address() as { port: number }, original = Error('stream command rejected');
  const trace: string[] = [];
  await assert.rejects(finishRecordedInputFixture([
    async () => { trace.push('stream'); await Promise.reject(original); },
    () => { trace.push('native'); },
    async () => { server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); trace.push('server'); },
    () => { trace.push('diagnostics'); },
  ]), error => error instanceof AggregateError && error.errors.length === 1 && error.errors[0] === original);
  assert.deepEqual(trace, ['stream','native','server','diagnostics']); assert.equal(server.listening, false);
  await assert.rejects(fetch(`http://127.0.0.1:${address.port}`), /fetch failed/);
});
test('independent cleanup failures cannot skip remaining resources or hide the first error', async () => {
  const first = Error('stream'), second = Error('native'); let closed = false;
  await assert.rejects(finishRecordedInputFixture([
    () => { throw first; }, () => { throw second; }, () => { closed = true; },
  ]), error => error instanceof AggregateError && error.errors[0] === first && error.errors[1] === second);
  assert.equal(closed, true);
});
