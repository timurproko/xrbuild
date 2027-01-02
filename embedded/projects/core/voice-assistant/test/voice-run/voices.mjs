// The speech synthesizer and its voices, as data. A language is added by listing its voices here and its wordings in
// phrasing/<language>.mjs; no code changes. Every file is pinned by SHA-256 and fetched once into the ignored model cache
// beside the speech clips, so nothing is committed and nothing runs that differs from what was pinned.
//
// Piper runs on this computer: no text leaves it. Its engine is MIT-licensed; each voice below was trained on a dataset
// whose licence allows any use (public domain or CC0), as the voice's MODEL_CARD in rhasspy/piper-voices states. No terms
// are accepted on anyone's behalf to download them.

const VOICE_HOST = 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/';

export const SYNTHESIZER = {
  name: 'Piper', version: '2023.11.14-2', license: 'MIT', source: 'https://github.com/rhasspy/piper',
  platforms: {
    win32: { url: 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip', sha256: 'f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea', exe: 'piper/piper.exe' },
  },
};

const voice = (id, path, model, config, license) => ({ id, model: { url: `${VOICE_HOST}${path}.onnx`, sha256: model }, config: { url: `${VOICE_HOST}${path}.onnx.json`, sha256: config }, license });

/** Voices by language. Russian comes next, then Ukrainian, Polish and German: ru_RU-denis and ru_RU-dmitri are CC0. */
export const VOICES = {
  en: [
    voice('joe', 'en/en_US/joe/medium/en_US-joe-medium', '58afce0321b8d9c46d7cdf9c16500cc55a793b4220212dba6b70fb788b3baf06', '3d6d5410b3795cb1950595247ef8f06190719e6fdbfa3a2356d8ec368e1aad33', 'CC0 (NabuCasa voice datasets)'),
    voice('ljspeech', 'en/en_US/ljspeech/medium/en_US-ljspeech-medium', '6f52a751e2349abe7a76735eb09dc1875298c77ea2342ffd2fef79ff81b87f22', '141d612cc0a95ed7efc1ca936b845c2364967f2e9217c5dbfcf69fc4d6c65860', 'Public domain (LJ Speech)'),
    voice('cori', 'en/en_GB/cori/medium/en_GB-cori-medium', '1899f98e5fb8310154f3c2973f4b8a929ba7245e722b3d3a85680b833d95f10d', 'e262c16d7f192f69d4edd6b4ef8a5915379e67495fcc402f1ab15eeb33da3d36', 'Public domain (LibriVox)'),
  ],
};

/**
 * How a case is said: which voice of its language, how fast (Piper's length scale: below 1 is faster) and what noise is
 * under it (pink noise at this many dB below the speech). With `--variants one` each case takes one of these, picked from
 * its id so it stays the same from run to run; `--variants all` says every case in each.
 */
export const VARIANTS = [
  { id: 'v1', voice: 0, speed: 1 },
  { id: 'v2', voice: 1, speed: 1 },
  { id: 'v3', voice: 2, speed: 1 },
  { id: 'fast', voice: 0, speed: 0.8 },
  { id: 'slow', voice: 1, speed: 1.25 },
  { id: 'noise20', voice: 2, speed: 1, snr: 20 },
  { id: 'noise10', voice: 0, speed: 1, snr: 10 },
];
