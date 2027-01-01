import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('the headset preparation window names an unexpected package failure', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'package-failure-view' });
  const app = createServer({ repo: REPO, workspace, port: await freePort(), developerMode: false });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  t.after(() => app.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(`${app.url.replace(/\/$/, '')}/gallery/fixtures/dialogs.html?state=test-layout-failed`, "document.documentElement.dataset.fixtureReady === 'true'");
    const text = await evaluate("document.querySelector('dialog[open]')?.innerText") as string;
    assert.match(text, /Package build failed: Packaging operation ended without a result\. See log/);
    if (process.env.XRB_EVIDENCE_DIR) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, 'headset-package-failure.png'), Buffer.from(data, 'base64'));
    }
  });
});
