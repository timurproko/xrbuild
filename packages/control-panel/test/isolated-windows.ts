// GUI fixtures must never create a window on the developer's working desktop.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export async function assertIsolatedWindowsDesktop(): Promise<void> {
  const runner = process.env.XRB_TEST_DESKTOP_RUNNER;
  const desktop = process.env.XRB_TEST_WINDOW_DESKTOP;
  assert.ok(runner && desktop, 'Run GUI fixtures through prerequisite-desktop-runner -- node --test; no visible desktop fallback');
  await promisify(execFile)(runner, ['--assert', desktop], { windowsHide: true, timeout: 5000 });
}
