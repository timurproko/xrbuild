// Sound as numbers: WAV files in and out, a change of sample rate and background noise. Plain code, so a run needs no
// audio tool besides the synthesizer.
import fs from 'node:fs';

export const RATE = 16000;

/** The samples of a 16-bit PCM WAV file as floats in -1..1, and its sample rate. Mono, or the first channel. */
export function readWavFile(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`${file} is not a WAV file`);
  let at = 12, rate = 0, channels = 1, bits = 16;
  while (at + 8 <= bytes.length) {
    const id = bytes.toString('ascii', at, at + 4), size = bytes.readUInt32LE(at + 4);
    if (id === 'fmt ') { channels = bytes.readUInt16LE(at + 10); rate = bytes.readUInt32LE(at + 12); bits = bytes.readUInt16LE(at + 22); }
    if (id === 'data') {
      if (bits !== 16) throw new Error(`${file} is not 16-bit`);
      const end = Math.min(bytes.length, at + 8 + size), frames = Math.floor((end - at - 8) / (2 * channels));
      const out = new Float32Array(frames);
      for (let i = 0; i < frames; i++) out[i] = bytes.readInt16LE(at + 8 + i * 2 * channels) / 32768;
      return { samples: out, rate };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error(`${file} has no audio`);
}

/** Writes 16 kHz mono 16-bit PCM, the format of the project's recorded clips. */
export function writeWavFile(file, samples, rate = RATE) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0, 'ascii'); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8, 'ascii');
  head.write('fmt ', 12, 'ascii'); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36, 'ascii'); head.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([head, data]));
}

/** A windowed-sinc change of sample rate; the low-pass keeps the voice clear of the aliasing a plain interpolation adds. */
export function resample(input, from, to = RATE) {
  if (from === to) return input;
  const ratio = to / from, cutoff = Math.min(1, ratio) * 0.95, zeros = 16, reach = zeros / cutoff;
  const out = new Float32Array(Math.floor(input.length * ratio));
  for (let i = 0; i < out.length; i++) {
    const center = i / ratio;
    let sum = 0;
    for (let k = Math.max(0, Math.ceil(center - reach)); k <= Math.min(input.length - 1, Math.floor(center + reach)); k++) {
      const x = center - k, t = cutoff * x;
      const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
      const window = 0.5 + 0.5 * Math.cos(Math.PI * x / reach);
      sum += input[k] * cutoff * sinc * window;
    }
    out[i] = sum;
  }
  return out;
}

export const silence = seconds => new Float32Array(Math.round(seconds * RATE));

export function join(parts) {
  const out = new Float32Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

/** A small seeded generator, so the same case gets the same noise in every run. */
function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function seedOf(text) { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

/** The loudness of the speech: the root mean square over the samples louder than a whisper, so pauses do not count. */
function speechRms(samples) {
  let sum = 0, n = 0;
  for (const s of samples) if (Math.abs(s) > 0.02) { sum += s * s; n++; }
  return n ? Math.sqrt(sum / n) : 0;
}

/** Adds pink noise (Paul Kellet's filter) `snr` dB below the speech over the whole sound, pauses included. */
export function withNoise(samples, snr, seed) {
  const next = random(seed), target = speechRms(samples) / 10 ** (snr / 20);
  const noise = new Float32Array(samples.length);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, sum = 0;
  for (let i = 0; i < noise.length; i++) {
    const white = next() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179; b1 = 0.99332 * b1 + white * 0.0750759; b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856; b4 = 0.55 * b4 + white * 0.5329522; b5 = -0.7616 * b5 - white * 0.016898;
    noise[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362; b6 = white * 0.115926;
    sum += noise[i] * noise[i];
  }
  const gain = target / Math.sqrt(sum / (noise.length || 1) || 1);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < out.length; i++) out[i] = samples[i] + noise[i] * gain;
  return out;
}
