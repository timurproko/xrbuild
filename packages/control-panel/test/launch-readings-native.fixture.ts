// Explicit real-host lane (ci-lanes.yml lane native). Intent (XR2-1125 part debug-tests-launch-readings): the App launch test's
// Desktop steps (Open app, Relaunch app, Stop while launching, a second press, each monitor) run against the built app-host.exe
// through the real panel server and write real readings, so a fault in the test itself is found here and not on a person's PC.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { REPO } from '../src/env.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { runOperationFixture } from './run-operation.fixture.ts';
// @ts-ignore the pc-checks engine is plain JavaScript
import { executeCheck } from '../../../tools/pc-checks/engine.mjs';

const workspace = process.env.XRB_TEST_NATIVE_WORKSPACE;
const enabled = process.platform === 'win32' && !!workspace;

test('App launch on Desktop with the real host writes its readings for every step', { skip: !enabled, timeout: 600_000 }, async t => {
  const f = await runOperationFixture(t), host = (await resolvedHostPaths(REPO, workspace!)).exe;
  assert.ok(host, 'the built host is required in this explicit lane');
  // The hosted runner has no GPU: --gpu=0 is the host's documented software compositing; the launch path under test is unchanged.
  f.panel.runner.start = (request: any) => f.start({ ...request, hostArgs: [...request.hostArgs, '--gpu=0'], hostExe: host, acquisitionHelper: undefined });
  const port = (f.server.server.address() as { port: number }).port, out = path.join(process.env.XRB_TEST_ROOT ?? process.env.TEMP!, 'launch-readings-report');
  fs.mkdirSync(out, { recursive: true });
  process.env.XRB_PC_CHECKS_UNATTENDED = '1';
  let files: string[] = [];
  try {
    files = await executeCheck({ check: 'launch', id: 'native', part: 'all', platform: 'desktop', app: 'desk', port, out, render: null, tracking: null, step: null, seconds: null }, { ownedOnly: false, answer: async () => 'Visible' });
  } finally {
    for (const file of fs.readdirSync(out)) console.log(`---- ${file}\n${fs.readFileSync(path.join(out, file), 'utf8')}`);
  }
  const report = fs.readFileSync(files[0], 'utf8');
  for (const heading of ['Open app on desktop:', 'Relaunch app on desktop:', 'Stop while launching on desktop:', 'Second press while launching on desktop:'])
    assert.ok(report.includes(heading), `the report has "${heading}"`);
  assert.match(report, /Monitor chosen: .* Window opened on: .*\./);
  assert.match(report, /Launch steps: pressed 0 ms, .*running \d/);
  assert.match(report, /After Stop: no app process is left\./);
});
