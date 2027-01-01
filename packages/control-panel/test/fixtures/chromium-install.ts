import fs from 'node:fs';
import path from 'node:path';
import { temporaryDirectorySync } from '@xr-build/test-runner/temp';

/**
 * A Chromium browser installed as Chrome lays itself out, for tests that script the lookup of the requesting program: the
 * program, and its engine's resources.pak in the folder named for its version, by which the panel tells it is a browser.
 * Returns the program's path.
 */
export function chromiumInstall(): string {
  const folder = temporaryDirectorySync(undefined, { prefix: 'chromium-install' }), version = path.join(folder, '159.0.8154.113');
  fs.mkdirSync(version);
  fs.writeFileSync(path.join(folder, 'chrome.exe'), '');
  fs.writeFileSync(path.join(version, 'resources.pak'), '');
  return path.join(folder, 'chrome.exe');
}
