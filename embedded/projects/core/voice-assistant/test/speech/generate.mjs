// Renders manifest.mjs to clips/*.wav (16 kHz, mono, 16-bit) with edge-tts and ffmpeg, both on PATH:
//   python -m pip install edge-tts && node --experimental-strip-types test/speech/generate.mjs
// The texts are the invented sample sentences of the test app, so nothing private reaches the voice service.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIPS, VOICES } from './manifest.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'clips');
fs.mkdirSync(out, { recursive: true });
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-clips-'));
for (const clip of CLIPS) {
  const wav = path.join(out, clip.file);
  if (fs.existsSync(wav)) continue;
  const mp3 = path.join(work, clip.file.replace('.wav', '.mp3'));
  // The voice service drops a connection now and then; a clip is rendered again, never skipped.
  for (let attempt = 1; ; attempt++) {
    try { execSynth(clip, mp3); break; } catch (error) { if (attempt === 5) throw error; }
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', mp3, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], { stdio: 'inherit' });
}
function execSynth(clip, mp3) {
  execFileSync(process.env.PYTHON ?? 'python', ['-m', 'edge_tts', '--voice', VOICES[clip.language], '--text', clip.text, '--write-media', mp3], { stdio: 'inherit' });
}
fs.rmSync(work, { recursive: true, force: true });
console.log(`${CLIPS.length} clips written to ${out}`);
