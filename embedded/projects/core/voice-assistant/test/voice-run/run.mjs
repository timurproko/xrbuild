// The voice run: says every case to the real Gift Workshop with synthesized voices, or types it, and saves what happened.
//   pnpm voice-run                      every case, spoken and typed
//   pnpm voice-run --only captain       cases whose id, group, step, control or scenario matches
//   pnpm voice-run --case en.captain-next   one case again (repeat the flag for more)
//   pnpm voice-run --failed             the cases that failed in the run before
//   pnpm voice-run --quick              the small set pull requests run
// Other flags: --mode speech|typed|both, --set tuning|held-out|all, --language en, --variants one|all,
// --settings '<json>'|<file.json> (Voice Assistant settings), --model <module> (exports createModel(settings)),
// --rules off, --label <name>, --against <run folder>, --out <folder>, --list, --render-quick.
// Each run writes results.jsonl, summary.md, summary.json and the audio it played to .runs/<time>-<label>/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_SETTINGS } from '../../src/types.ts';
import { speechFiles } from '../speech/support.mjs';
import { APP } from './app.mjs';
import { buildCases, phrasingOf, turnText, withVariants } from './cases.mjs';
import { openApp } from './driver.mjs';
import { join, readWavFile, seedOf, silence, withNoise, writeWavFile } from './audio.mjs';
import { cachedFile, render, rendered, voiceOf } from './synth.mjs';
import { SYNTHESIZER, VARIANTS, VOICES } from './voices.mjs';
import { QUICK, QUICK_VARIANT } from './quick.mjs';
import { differences, expectedOf, failedStage, filled, markdown, summarize, transcriptErrors } from './score.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const clipsDir = path.join(here, 'clips');
const LEAD = 1, GAP = 2.5, TAIL = 3;

const SETUP = { text: 'fill', choice: 'choose', toggle: 'toggle' };
const setupAction = control => SETUP[control.kind] ?? 'set';

/** The pieces of sound of a case: the lead-in, then each turn with the silence after it; noise over all of it. */
function caseAudio(c, source) {
  const parts = [silence(LEAD)];
  c.turns.forEach((turn, i) => {
    const pieces = (Array.isArray(turn.text) ? turn.text : [turn.text]).map(part => typeof part === 'string' ? source(part, i) : silence(part.pause));
    parts.push(join([...pieces, silence(turn.gap ?? (i === c.turns.length - 1 ? TAIL : GAP))]));
  });
  if (!c.variant.snr) return parts;
  const whole = withNoise(join(parts), c.variant.snr, seedOf(c.id));
  let at = 0;
  return parts.map(part => whole.slice(at, at += part.length));
}

const clipName = (c, turn, piece) => `${c.id.replace(/[^a-z0-9.-]/gi, '_')}-${turn + 1}-${piece}.wav`;

async function prepare(driver, c) {
  await driver.goto(c.scene);
  for (const [id, value] of Object.entries(c.setup?.values ?? {})) await driver.perform(id, setupAction(driver.registry.control(id)), value);
  if (c.setup?.focus) await driver.perform(c.setup.focus, 'open');
}

/** Runs one case: the click result first, then the same start again with the voice (or the keyboard). */
async function runCase(driver, c, mode, source, runDir, typedPassed) {
  const started = performance.now();
  const result = { id: c.id, mode, set: c.set, group: c.group, scene: c.scene, control: c.control, scenario: c.scenario, language: c.language, said: c.turns.map(turnText), expectedActions: c.expectedActions };
  try {
    await prepare(driver, c);
    for (const [id, type, value] of c.do) await driver.perform(id, type, value);
    const expected = expectedOf(driver.snapshot(), c.expect);
    await prepare(driver, c);
    result.before = driver.snapshot();
    const recording = driver.record(c.expectedActions);
    const turnSnapshots = [];
    if (mode === 'speech') {
      const parts = caseAudio(c, source);
      await driver.hear(parts[0]);
      for (const part of parts.slice(1)) { await driver.hear(part); turnSnapshots.push(driver.snapshot()); }
      if (runDir) { const file = path.join(runDir, 'audio', `${c.id}.wav`); writeWavFile(file, join(parts)); result.audio = path.relative(runDir, file); }
      result.variant = { ...c.variant, voice: voiceOf(c.language, c.variant.voice).id };
    } else for (const turn of c.turns) { await driver.type(turnText(turn)); turnSnapshots.push(driver.snapshot()); }
    recording.stop();
    const actual = driver.snapshot();
    const chosen = recording.events.filter(e => e.type === 'checked').flatMap(e => [...e.actions]);
    const turnChecks = c.turns.map((turn, i) => turn.expect ? differences(turn.expect, turnSnapshots[i], { only: true }) : []);
    result.expected = expected; result.actual = actual; result.chosen = chosen; result.events = recording.events;
    result.diff = differences(expected, actual);
    if (turnChecks.some(d => d.length)) result.turnDiffs = turnChecks;
    result.outcome = [...recording.events].reverse().find(e => ['declined', 'clarify', 'proposal', 'ran', 'error'].includes(e.type))?.type ?? null;
    if (c.form) result.filled = filled(c, turnSnapshots, actual);
    if (mode === 'speech') {
      result.heard = recording.turns;
      result.transcript = transcriptErrors(result.said.join(' '), recording.turns.filter(t => !t.refused).map(t => t.text).join(' '));
    }
    result.pass = !result.diff.length && !result.turnDiffs;
    if (!result.pass) result.stage = failedStage({ mode, c, heard: recording.turns, partial: recording.partial, chosen, transcript: result.transcript, typedPassed });
  } catch (error) {
    result.pass = false; result.stage = 'run'; result.error = error instanceof Error ? error.stack : String(error);
    result.chosen ??= []; result.diff ??= [];
  }
  result.ms = Math.round(performance.now() - started);
  return result;
}

function machine() {
  let gpu = 'unknown';
  if (process.platform === 'win32') {
    const found = spawnSync('powershell.exe', ['-NoProfile', '-Command', '(Get-CimInstance Win32_VideoController).Name -join ", "'], { encoding: 'utf8' });
    if (found.status === 0 && found.stdout.trim()) gpu = found.stdout.trim();
  }
  return { cpu: os.cpus()[0]?.model.trim() ?? 'unknown', cores: os.cpus().length, gpu, os: `${os.type()} ${os.release()}`, node: process.version };
}

const runsOf = out => fs.existsSync(out) ? fs.readdirSync(out).filter(name => fs.existsSync(path.join(out, name, 'results.jsonl'))).sort() : [];
const readResults = dir => fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));

async function loadSettings(value) {
  if (!value) return {};
  return JSON.parse(value.trim().startsWith('{') ? value : fs.readFileSync(value, 'utf8'));
}

/**
 * Runs the chosen cases and returns `{ results, summary, dir }`. `clips` plays the committed quick clips instead of
 * rendering, as a pull request does; `write: false` keeps nothing on disk.
 */
export async function runVoice(options = {}) {
  const started = performance.now();
  const languages = options.languages ?? ['en'];
  const modes = options.mode === 'speech' ? ['speech'] : options.mode === 'typed' ? ['typed'] : ['typed', 'speech'];
  const sets = options.set === 'tuning' ? ['tuning'] : options.set === 'held-out' ? ['held-out'] : ['tuning', 'held-out'];
  const settings = { ...(options.settings ?? {}) };
  const model = options.modelModule ? await (await import(pathToFileURL(path.resolve(options.modelModule)).href)).createModel({ ...DEFAULT_SETTINGS, ...settings }) : { async infer() { return { output: '', ms: 0 }; } };
  const phrasings = {};
  for (const language of languages) for (const set of sets) phrasings[`${language}|${set}`] = await phrasingOf(language, set);
  const sample = label => phrasings[`${languages[0]}|tuning`]?.samples[label] ?? 'Maple';
  const log = options.log ?? (line => console.log(line));

  log('Opening the Gift Workshop');
  const files = modes.includes('speech') ? await speechFiles(settings.languages ?? DEFAULT_SETTINGS.languages) : null;
  const driver = await openApp({ files, settings, model, fixedPhrases: options.rules !== false, sample });
  try {
    const catalog = {};
    for (const scene of APP.scenes) { await driver.goto(scene); catalog[scene] = { controls: driver.controls() }; }
    let cases = Object.entries(phrasings).flatMap(([key, phrasing]) => { const [language, set] = key.split('|'); return buildCases(catalog, language, set, phrasing); });
    const out = options.out ?? path.join(here, '.runs');
    const previousName = options.against ? path.basename(options.against) : runsOf(out).at(-1);
    const previousDir = options.against ?? (previousName ? path.join(out, previousName) : null);
    const previous = previousDir && fs.existsSync(path.join(previousDir, 'results.jsonl')) ? readResults(previousDir) : null;
    if (options.quick) cases = cases.filter(c => QUICK.some(q => q.id === c.id));
    if (options.only) { const match = new RegExp(options.only, 'i'); cases = cases.filter(c => [c.id, c.group, c.scene, c.control, c.scenario].some(v => v && match.test(v))); }
    if (options.cases?.length) cases = cases.filter(c => options.cases.includes(c.id) || options.cases.some(id => c.id.startsWith(`${id}@`)));
    if (options.failed) { const failed = new Set((previous ?? []).filter(r => !r.pass).map(r => r.id)); cases = cases.filter(c => failed.has(c.id)); }
    cases = options.quick ? cases.map(c => ({ ...c, variant: QUICK_VARIANT })) : withVariants(cases, options.variants);
    if (options.list) { for (const c of cases) log(`${c.id}  ${c.turns.map(turnText).join(' / ')}`); return { cases }; }
    if (!cases.length) throw new Error('No case matches');

    // Every sentence is rendered before the first case runs, so the run itself only listens.
    let source = null;
    if (modes.includes('speech')) {
      if (options.clips) {
        source = (text, turn, c) => readWavFile(path.join(clipsDir, clipName(c, turn, seedOf(text).toString(36)))).samples;
      } else {
        const lines = cases.flatMap(c => c.turns.flatMap(t => (Array.isArray(t.text) ? t.text : [t.text]).filter(p => typeof p === 'string').map(text => ({ language: c.language, voice: c.variant.voice, speed: c.variant.speed, text }))));
        const made = await render(lines, { onProgress: n => { if (n % 25 === 0) log(`  rendered ${n}`); } });
        if (made) log(`Rendered ${made} sentences with Piper`);
        source = (text, turn, c) => rendered(c.language, c.variant.voice, c.variant.speed, text);
      }
    }
    if (options.renderQuick) {
      fs.mkdirSync(clipsDir, { recursive: true });
      for (const c of cases) c.turns.forEach((t, i) => (Array.isArray(t.text) ? t.text : [t.text]).filter(p => typeof p === 'string').forEach(text => fs.copyFileSync(cachedFile(voiceOf(c.language, c.variant.voice), c.variant.speed, text), path.join(clipsDir, clipName(c, i, seedOf(text).toString(36))))));
      log(`Clips for ${cases.length} quick cases written to ${clipsDir}`);
      return { cases };
    }

    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const name = `${stamp}${options.label ? `-${options.label.replace(/[^a-z0-9-]/gi, '-')}` : ''}`;
    const dir = options.write === false ? null : path.join(out, name);
    if (dir) fs.mkdirSync(path.join(dir, 'audio'), { recursive: true });
    const results = [];
    for (const [i, c] of cases.entries()) {
      let typedPassed;
      for (const mode of modes) {
        const result = await runCase(driver, c, mode, source && ((text, turn) => source(text, turn, c)), dir, typedPassed);
        if (mode === 'typed') typedPassed = result.pass;
        results.push(result);
        if (dir) fs.appendFileSync(path.join(dir, 'results.jsonl'), JSON.stringify(result) + '\n');
      }
      const last = results.slice(-modes.length);
      log(`${String(i + 1).padStart(4)}/${cases.length} ${last.map(r => `${r.mode} ${r.pass ? 'pass' : `FAIL (${r.stage})`}`).join(', ')}  ${c.set === 'held-out' ? c.id.replace(/\.h\..*/, '.h.…') : c.id}`);
    }
    const summary = summarize(results, previous);
    const run = {
      name, when: new Date().toISOString(), machine: machine(), driver: 'in process (the mounted scene, speech on the real recogniser)',
      model: options.modelModule ? path.basename(options.modelModule) : 'none (fixed phrases only)', rules: options.rules !== false,
      settings: { ...DEFAULT_SETTINGS, ...settings }, languages, modes, sets,
      voices: `${SYNTHESIZER.name} ${SYNTHESIZER.version}: ${languages.map(l => VOICES[l].map(v => `${v.id} (${v.license})`).join(', ')).join('; ')}`,
      variants: options.quick ? `quick (${QUICK_VARIANT.id})` : options.variants === 'all' ? `all ${VARIANTS.length}` : 'one per case', against: previousName ?? null,
      seconds: (performance.now() - started) / 1000, cases: cases.length,
    };
    if (dir) {
      fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ run, summary }, null, 2));
      fs.writeFileSync(path.join(dir, 'summary.md'), markdown(run, summary, results));
    }
    return { results, summary, run, dir };
  } finally { await driver.close(); }
}

function parse(argv) {
  const options = { cases: [] };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i], value = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${flag} needs a value`); return v; };
    switch (flag) {
      case '--only': options.only = value(); break;
      case '--case': options.cases.push(value()); break;
      case '--failed': options.failed = true; break;
      case '--quick': options.quick = true; break;
      case '--mode': options.mode = value(); break;
      case '--set': options.set = value(); break;
      case '--language': options.languages = value().split(','); break;
      case '--variants': options.variants = value(); break;
      case '--settings': options.settingsText = value(); break;
      case '--model': options.modelModule = value(); break;
      case '--rules': options.rules = value() !== 'off'; break;
      case '--label': options.label = value(); break;
      case '--against': options.against = path.resolve(value()); break;
      case '--out': options.out = path.resolve(value()); break;
      case '--list': options.list = true; break;
      case '--render-quick': options.renderQuick = true; options.quick = true; options.mode = 'speech'; break;
      case '--clips': options.clips = true; break;
      default: throw new Error(`Unknown flag ${flag}; see the top of test/voice-run/run.mjs`);
    }
  }
  return options;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const options = parse(process.argv.slice(2));
  options.settings = await loadSettings(options.settingsText);
  const { dir, summary } = await runVoice(options);
  if (dir) {
    console.log(`\n${fs.readFileSync(path.join(dir, 'summary.md'), 'utf8').split('\n## ')[0]}`);
    for (const [mode, m] of Object.entries(summary.modes)) console.log(`${mode}: ${Object.entries(m.bySet).map(([set, t]) => `${set} ${t.passed}/${t.total}`).join(', ')}${summary.comparison[mode] ? `; ${summary.comparison[mode].better.length} better, ${summary.comparison[mode].worse.length} worse` : ''}`);
    console.log(`Saved to ${dir}`);
  }
  process.exit(0);
}
