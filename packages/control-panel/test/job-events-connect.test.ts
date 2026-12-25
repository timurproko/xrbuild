// A page reads its jobs and opens its event stream later, and a dropped stream reconnects later still: a job line or
// change sent in between reached no page. The page names the revision of its jobs read when it connects, and the panel
// sends that stream each job that changed since, whole; a page whose jobs did not change gets nothing extra. A page's
// stream can also open before its jobs read answers: it names no read, and gets every job as the read lists it.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import type { JobContext } from '../src/jobs.ts';
import { createServer } from '../src/server.ts';

test('a connecting event stream gets each job changed since the jobs read it names, or every job when it names none, with its lines', { timeout: 30000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'job-events-connect' }), repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(repo); await fs.mkdir(workspace);
  const port = await freePort(), server = createServer({ repo, workspace, port });
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  let context!: JobContext, finish!: () => void;
  await new Promise<void>(resolve => server.panel.jobs.start('package', null, 'build and package (Station): progress 0.1.1', async ctx => {
    context = ctx; resolve();
    await new Promise<void>(done => { finish = done; });
  }));
  const job = server.panel.jobs.list().find(item => item.kind === 'package')!;
  const readJobs = async () => await (await fetch(`${server.url}api/jobs`)).json() as { revision: string };
  // What the panel writes to a new stream before the `run` event every connection gets.
  const onConnect = async (revision: string) => {
    const controller = new AbortController();
    const response = await fetch(`${server.url}api/events?jobs=${encodeURIComponent(revision)}`, { signal: controller.signal });
    const reader = response.body!.getReader(), decoder = new TextDecoder();
    let text = '';
    while (!text.includes('event: run\n')) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    controller.abort();
    return text.slice(0, text.indexOf('event: run\n')).split('\n\n').filter(block => block.startsWith('event: '))
      .map(block => ({ type: /^event: (.*)$/m.exec(block)![1], data: JSON.parse(/^data: (.*)$/m.exec(block)![1]!) }));
  };
  try {
    const read = await readJobs();
    context.line('pipeline: resolve');
    context.line('pipeline: stage');
    context.line('closure: 22,900 files, 3,962,403,737 bytes to copy');
    const missed = await onConnect(read.revision);
    // Every line the job holds: the panel admits a job once passive work has drained, so its first line is the queue's.
    assert.deepEqual(missed.map(event => [event.type, event.data.id, event.data.state, event.data.stage, event.data.lines]), [
      ['job', job.id, 'running', 'stage', ['Starting: the job it waited for has ended.', 'pipeline: resolve', 'pipeline: stage', 'closure: 22,900 files, 3,962,403,737 bytes to copy']],
    ]);

    assert.deepEqual(await onConnect((await readJobs()).revision), [], 'no job changed since this read');
    assert.deepEqual((await onConnect('')).map(event => [event.type, event.data.id, event.data.state, event.data.lines.length]),
      [['job', job.id, 'running', 4]], 'a stream that names no read gets every job with its lines');
  } finally { finish(); }
});
