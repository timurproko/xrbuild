import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { resolveRendering } from '@app/runtime';
import { parsePortableRunValues } from '../src/portable-run-values.ts';
import { readProject } from '../src/projects.ts';
import { renderForRuntime } from '../ui/shared/models/render-settings.js';

// Intent: the requested legacy saved Type reads as FSR1, while an app that actually chose Linear keeps Linear.
test('a project reads the legacy Default upscaler as FSR1', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'upscaler-manifest' });
  const config = { kind: 'app', name: 'Launcher', rendering: { upscale: '75', upscaler: 'default' }, renderingDefaults: { upscaler: 'linear' } };
  await writeFile(path.join(dir, 'app.json'), JSON.stringify(config));
  const project = await readProject(dir, 'launcher', null);
  assert.ok(project?.manifest, JSON.stringify(project?.errors));
  assert.deepEqual(project.manifest.rendering, { upscale: '75', upscaler: 'fsr1' });
  assert.equal(resolveRendering(renderForRuntime(project.manifest)).upscaler, 'fsr1');
});

test('saved desktop Run settings read the legacy Type as FSR1 and keep explicit Linear', () => {
  const render = { upscale: '75', renderScale: .75 };
  assert.deepEqual(parsePortableRunValues('desktop', { render: { ...render, upscaler: 'default' } }), { render: { ...render, upscaler: 'fsr1' } });
  assert.deepEqual(parsePortableRunValues('desktop', { render: { ...render, upscaler: 'linear' } }), { render: { ...render, upscaler: 'linear' } });
});
