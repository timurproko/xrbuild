import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { resolvePackagerInputs, stageResolvedInputs } from '../src/package-staging.ts';
import type { PackagerBuildOptions } from '../src/packagers.ts';
import type { VoiceFile } from '../src/voice-model-store.ts';
import { VOICE_CLIP } from './voice-clip.fixture.ts';

const core = fileURLToPath(new URL('../../../', import.meta.url));
const recording: VoiceFile = { id: 'recorded-english', url: 'https://huggingface.co/recorded-english', path: 'en-color-blue.wav',
  sha256: VOICE_CLIP.sha256, size: VOICE_CLIP.size, license: 'fixture' };

test('approved offline staging includes supplied voice inputs and notices and omits assets without a voice input', async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-package' }));
  const app = path.join(root, 'launcher');
  await fs.mkdir(app);
  await fs.copyFile(path.join(core, 'embedded/projects/core/launcher/index.html'), path.join(app, 'index.html'));
  const options: PackagerBuildOptions = { app, runtimeDir: '', plugins: [],
    selection: { input: 'none', inputs: [], display: 'desktop', platform: '' }, projectName: 'Launcher', identity: {},
    out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
  const stage = async (name: string, input: PackagerBuildOptions) => {
    const folder = path.join(root, name);
    return stageResolvedInputs(await resolvePackagerInputs(input, true, folder), folder);
  };
  const launcher = await stage('launcher-stage', options);
  assert.equal(Object.keys(launcher.stagedTree!.files).some(file => file.startsWith('app/voice-assets/')), false);
  const voiceApp = path.join(root, 'voice-app');
  await fs.mkdir(voiceApp);
  await fs.copyFile(path.join(core, 'embedded/projects/core/voice-assistant/index.html'), path.join(voiceApp, 'index.html'));
  const voice = { root: path.join(core, 'embedded/projects/core/voice-assistant/test/speech/clips'),
    notices: path.join(core, 'embedded/projects/core/voice-assistant/licenses'), files: [recording] };
  const selected = await stage('voice', { ...options, app: voiceApp, projectName: 'Voice Assistant', voice });
  const included = Object.keys(selected.stagedTree!.files).filter(file => file.startsWith('app/voice-assets/')).sort();
  assert.deepEqual(included, ['app/voice-assets/en-color-blue.wav', 'app/voice-assets/licenses/APACHE-2.0.txt',
    'app/voice-assets/licenses/GEMMA-PROHIBITED-USE.md', 'app/voice-assets/licenses/GEMMA-TERMS.md',
    'app/voice-assets/licenses/NOTICE.txt', 'app/voice-assets/licenses/ONNXRUNTIME-MIT.txt', 'app/voice-assets/licenses/SILERO-MIT.txt']);
  assert.deepEqual(await fs.readFile(path.join(selected.app, 'voice-assets/en-color-blue.wav')), await fs.readFile(path.join(voice.root, recording.path)));
  assert.match(await fs.readFile(path.join(selected.app, 'index.html'), 'utf8'), /<meta name="app-voice-assets" content="\.\/voice-assets\/">/);
});
