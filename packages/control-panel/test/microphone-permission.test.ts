import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { portableHostConfig } from '../src/package-content.ts';
import { Panel } from '../src/panel.ts';
import type { Manifest } from '../src/projects.ts';

// Intent (Voice Assistant can listen when it runs on Desktop): the host opens the microphone only for an app whose
// launch config says "microphone": true. A run and a package write it for an app whose componentLibraries declares
// Voice Assistant, and never for one that does not, such as Launcher.
test("a run and a package of Voice Assistant let the host open the microphone; Launcher's do not", async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'microphone' });
  const panel = new Panel(REPO, workspace, { send() {} } as ConstructorParameters<typeof Panel>[2]);
  onTeardown(t, () => panel.dispose());
  const own = panel as unknown as { nativeProviders: unknown; runtimeConfig(m: Manifest, selection: object): Promise<{ microphone?: true }> };
  own.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const selection = { input: 'none', inputs: [], display: 'desktop', platform: '' };
  for (const [app, microphone] of [['voice-assistant', true], ['launcher', undefined]] as const) {
    const manifest = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core', app, 'app.json'), 'utf8')) as Manifest;
    const run = await own.runtimeConfig(manifest, selection);
    assert.equal(run.microphone, microphone, `${app} run`);
    const packaged = portableHostConfig({ plugins: [], selection, config: { ...selection, plugins: {}, ...run } }) as { microphone?: true };
    assert.equal(packaged.microphone, microphone, `${app} package`);
  }
});
