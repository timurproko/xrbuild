import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JobRefused, JobRunner } from '../src/jobs.ts';

test('review choice lets Runs and previews overlap a voice download in either order', async () => {
  for (const kind of ['run', 'preview-run'] as const) for (const downloadFirst of [true, false]) {
    const jobs = new JobRunner();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const download = () => jobs.start('voice-model-download', 'voice-app', 'Download voice models', () => gate);
    const run = () => jobs.start(kind, 'other-app', 'Run another app', () => gate);
    const first = downloadFirst ? download() : run();
    const second = downloadFirst ? run() : download();
    try {
      assert.equal(first.state, 'running');
      assert.equal(second.state, 'running');
    } finally { release(); await Promise.all([jobs.wait(first), jobs.wait(second)]); }
    assert.equal(first.state, 'done');
    assert.equal(second.state, 'done');
  }
});

test('review choice keeps maintenance and source export behind a voice download', async () => {
  const jobs = new JobRunner();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const download = jobs.start('voice-model-download', 'voice-app', 'Download voice models', () => gate);
  try {
    for (const kind of ['update', 'desktop-setup', 'cache-cleanup'] as const)
      assert.throws(() => jobs.start(kind, null, kind, async () => {}), JobRefused);
    const source = jobs.start('source-export', 'other-app', 'Export source', async () => {});
    assert.equal(source.state, 'queued');
    assert.equal(source.waitingFor, 'Download voice models');
    release();
    await Promise.all([jobs.wait(download), jobs.wait(source)]);
    assert.equal(source.state, 'done');
  } finally { release(); await jobs.wait(download); }
});
