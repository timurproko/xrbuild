// Renders sentences with Piper on this computer, in 16 kHz mono as the microphone delivers them. A rendered sentence is
// kept in the ignored .audio folder under a key of the engine, the voice, the speed and the text: Piper varies a little
// from one rendering to the next, so a run hears exactly the sound the run before it heard until one of those changes.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SYNTHESIZER, VOICES } from './voices.mjs';
import { RATE, readWavFile, resample, writeWavFile } from './audio.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// The same ignored cache the speech tests fetch their pinned models into, by SHA-256.
const models = path.join(here, '..', 'speech', '.models');
const engines = path.join(here, '.engine');
export const audioDir = path.join(here, '.audio');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

async function pinned({ url, sha256 }) {
  const stored = path.join(models, sha256);
  if (fs.existsSync(stored) && sha(fs.readFileSync(stored)) === sha256) return stored;
  // A voice is tens of megabytes and the host may drop the connection part way: the download goes on from where it broke.
  const parts = [];
  let received = 0, done = false;
  for (let attempt = 1; !done; attempt++) {
    try {
      const response = await fetch(url, { headers: received ? { Range: `bytes=${received}-` } : {} });
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      if (received && response.status !== 206) { parts.length = 0; received = 0; }
      for await (const chunk of response.body) { parts.push(chunk); received += chunk.length; }
      done = true;
    } catch (error) { if (attempt === 8) throw error; }
  }
  const bytes = Buffer.concat(parts);
  if (sha(bytes) !== sha256) throw new Error(`${url} is not the pinned file`);
  fs.mkdirSync(models, { recursive: true });
  fs.writeFileSync(stored, bytes);
  return stored;
}

/** The Piper executable, unpacked once from the pinned release. */
async function engine() {
  const release = SYNTHESIZER.platforms[process.platform];
  if (!release) throw new Error(`The synthesizer is pinned for ${Object.keys(SYNTHESIZER.platforms).join(', ')} only; this is ${process.platform}`);
  const folder = path.join(engines, release.sha256.slice(0, 16)), exe = path.join(folder, release.exe);
  if (fs.existsSync(exe)) return exe;
  const archive = await pinned(release);
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder, { recursive: true });
  // Windows' own tar reads zip archives; Git's tar on PATH does not, so it is named by its place.
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  const unpacked = spawnSync(tar, ['-xf', archive, '-C', folder], { encoding: 'utf8' });
  if (unpacked.status !== 0 || !fs.existsSync(exe)) throw new Error(`The synthesizer could not be unpacked: ${unpacked.stderr || unpacked.error?.message}`);
  return exe;
}

export const voiceOf = (language, index) => {
  const list = VOICES[language];
  if (!list?.length) throw new Error(`No voice is listed for ${language} in voices.mjs`);
  return list[index % list.length];
};

const keyOf = (voice, speed, text) => sha(JSON.stringify([SYNTHESIZER.version, voice.model.sha256, speed, text])).slice(0, 32);
export const cachedFile = (voice, speed, text) => path.join(audioDir, `${keyOf(voice, speed, text)}.wav`);

/**
 * Renders every line not rendered yet, one Piper process per voice and speed. `lines` are `{ language, voice, speed, text }`
 * with `voice` an index into the language's voices. Returns how many were rendered now.
 */
export async function render(lines, { onProgress } = {}) {
  const missing = new Map();
  for (const line of lines) {
    const voice = voiceOf(line.language, line.voice), file = cachedFile(voice, line.speed, line.text);
    if (fs.existsSync(file)) continue;
    const group = `${voice.id}|${line.speed}`;
    if (!missing.has(group)) missing.set(group, { voice, speed: line.speed, items: new Map() });
    missing.get(group).items.set(file, line.text);
  }
  if (!missing.size) return 0;
  const exe = await engine();
  fs.mkdirSync(audioDir, { recursive: true });
  // Piper writes at its own rate beside the cached file, which is then made from it; the raw file never outlives the call.
  const raws = [];
  let done = 0;
  try {
    for (const { voice, speed, items } of missing.values()) {
      const [model, config] = [await pinned(voice.model), await pinned(voice.config)];
      const jobs = [...items].map(([file, text]) => ({ file, text, raw: `${file}.piper.wav` }));
      raws.push(...jobs.map(job => job.raw));
      const input = jobs.map(job => JSON.stringify({ text: job.text, output_file: job.raw })).join('\n') + '\n';
      const run = spawnSync(exe, ['--quiet', '--json-input', '--model', model, '--config', config, '--length_scale', String(speed), '--sentence_silence', '0'], { input, encoding: 'utf8', cwd: path.dirname(exe), maxBuffer: 64 * 1024 * 1024 });
      if (run.status !== 0) throw new Error(`Piper failed for ${voice.id}: ${run.stderr || run.error?.message}`);
      for (const job of jobs) {
        const { samples, rate } = readWavFile(job.raw);
        writeWavFile(job.file, resample(samples, rate, RATE));
        done++;
        onProgress?.(done);
      }
    }
  } finally { for (const raw of raws) fs.rmSync(raw, { force: true }); }
  return done;
}

/** A rendered line's samples at 16 kHz; `render` must have made it. */
export function rendered(language, voiceIndex, speed, text) {
  return readWavFile(cachedFile(voiceOf(language, voiceIndex), speed, text)).samples;
}
