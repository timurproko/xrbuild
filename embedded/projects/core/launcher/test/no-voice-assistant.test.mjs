import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { build } from 'vite';
import configFactory from '../vite.config.js';

const sampleRoot = fileURLToPath(new URL('../', import.meta.url));
if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

// Apps that do not declare Voice Assistant must load none of it (task: typed commands, piece 1).
test('the Launcher production bundle holds no Voice Assistant code, model runtime or worker', async (t) => {
  const config = configFactory();
  const out = path.join(await temporaryDirectory(t, { prefix: 'launcher-no-voice' }), 'app');
  await build({ ...config, configFile: false, root: sampleRoot, logLevel: 'silent', build: { ...config.build, outDir: out } });
  const files = (await fs.readdir(out, { recursive: true, withFileTypes: true })).filter(f => f.isFile());
  assert.ok(files.length > 0);
  const markers = [/voice-assistant/i, /functiongemma/i, /onnxruntime/i, /VoiceAssistantProvider/, /useVoiceControl/];
  for (const file of files) {
    const relative = path.relative(out, path.join(file.parentPath, file.name));
    assert.doesNotMatch(relative, /voice|onnx|gemma/i, relative);
    if (!/\.(js|mjs|css|html|json|webmanifest)$/.test(file.name)) continue;
    const text = await fs.readFile(path.join(file.parentPath, file.name), 'utf8');
    for (const marker of markers) assert.doesNotMatch(text, marker, `${relative} contains ${marker}`);
  }
  const app = JSON.parse(await fs.readFile(path.join(sampleRoot, 'app.json'), 'utf8'));
  assert.equal(JSON.stringify(app.componentLibraries ?? {}).includes('voice-assistant'), false);
});
