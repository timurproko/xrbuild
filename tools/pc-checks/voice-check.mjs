// The Voice microphone check (Debug Tests only; docs/pc-checks.md): the chosen app, a Voice Assistant app, runs on the Quest
// and the wearer says what its status line reads and whether spoken words reached it. Only the wearer can hear the room.
import { observeHeadset } from './immersive.mjs';
import { YES_NO, isYes, yesNoOther } from './answers.mjs';

/** What each step asks, in order. The answers are kept in the report; the log holds the session each was asked in. */
export const VOICE_STEPS = [
  { label: 'Microphone', question: 'Allow the microphone if the headset asks. Does the status line under the panel say Listening?', choices: yesNoOther('The headset permission prompt can hide the status line so the wearer cannot see it to answer Yes or No.'), display: { question: 'Allow the microphone: does the status line say Listening?' } },
  { label: 'Speech', question: 'Say "continue". Did the words appear?', choices: YES_NO },
  { label: 'Continue', question: 'Did the app move to the next step?', choices: YES_NO },
  { label: 'Push to talk', question: 'Hold the V key or the microphone button on the panel and say "go back". Did it go back while you held it?', choices: YES_NO, display: { question: 'Hold V and say "go back": did it go back while you held it?' } },
];

export async function collectVoice(run, io) {
  const { step, api, sleep, ask, reading, relaunch, advance } = io;
  const rows = [];
  await relaunch(() => observeHeadset(run, { general: { inputs: ['hand', 'controller'] } }, api, sleep, step, async (read, { lane, mode, document }, stop) => {
    for (const { label, question, choices, display } of VOICE_STEPS) {
      await ask(question, choices, display);
      const row = { lane, mode, document, label, ...(stop.moved() ? { movedOn: true } : {}) };
      rows.push(row); reading(row);
    }
  }, advance, 'App open'));
  return rows;
}

/** One line per question; the answers themselves are in the report. */
export function voiceResults(rows) {
  const lines = ['Voice microphone in the headset (the answers are in the report; a headset opens its own microphone, so Settings offers System default alone):'];
  for (const row of rows) lines.push(`  ${row.label}: asked in ${row.mode ?? 'an unknown'} session${row.movedOn ? ', moved on by the person, so not an answer' : ''}`);
  return lines;
}

/** The runner Debug Tests calls: one run of the chosen app on the Quest, the questions, then the log lines. */
export async function voiceMicrophoneCheck(run, step, io, begin) {
  begin();
  step(`starting ${run.label} on the Quest over the cable.`);
  return { phases: [], results: voiceResults(await collectVoice(run, io)) };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Voice Assistant on Quest 2 (Debug Tests only): the Gift Workshop measures itself on the Quest and the test reads the numbers
// from the panel. Nothing here blocks: a number over its budget is printed as such and the captain decides what follows.

/** Quest 2's frame budget at 72 Hz, in ms. */
export const FRAME_BUDGET_MS = 13.9;
const NO_FRAME_WAIT_S = 60, AUTOMATIC_WAIT_S = 200, SPOKEN_WAIT_S = 75, KEEP_AWAKE_S = 20;

const valueText = reading => `${reading.value}${reading.unit ? ` ${reading.unit}` : ''}`;
/** A reading as the dialog shows it while the test runs: a name and a value. */
export const readingMessage = reading => `${reading.name}: ${valueText(reading)}`;

/** The lines the log and the summary hold: each number once, frame times against the 72 Hz budget, replies with no bar. */
export function voiceQuestResults(readings, memory = {}) {
  const lines = ['Voice Assistant on Quest 2 (the Gift Workshop measured on the headset; it reports and never blocks):'];
  for (const reading of readings) {
    const frame = /^Frame time .+ (median|p95)$/.test(reading.name) && typeof reading.value === 'number';
    lines.push(`  ${readingMessage(reading)}${frame ? ` (72 Hz budget ${FRAME_BUDGET_MS} ms: ${reading.value <= FRAME_BUDGET_MS ? 'within' : 'over'})` : ''}`);
  }
  for (const [name, value] of Object.entries(memory)) lines.push(`  ${name}: ${value === null ? 'not read' : `${value} MB`}`);
  return lines;
}

/** The free memory the Quest reports, in MB, from `dumpsys meminfo`; null when it cannot be read. */
export function freeMemoryMb(text) {
  const kilobytes = /Free RAM:\s*([\d,.]+)\s*K/i.exec(String(text ?? ''))?.[1];
  return kilobytes ? Math.round(Number(kilobytes.replace(/[,.]/g, '')) / 1024) : null;
}

/** adb reads of the one Quest on the cable; every one answers null when it cannot be made. */
async function questReads(run) {
  const { machineReaders, panelAdb } = await import('./connection.mjs');
  const adb = await panelAdb(run.workspace).catch(() => null);
  if (!adb) return { keepAwake: async () => {}, release: async () => {}, free: async () => null };
  const readers = machineReaders(adb);
  const serial = async () => /^(\S+)\s+device\b/m.exec(String(await readers.devices() ?? '').split(/\r?\n/).filter(line => !line.includes('._adb-tls')).join('\n'))?.[1] ?? null;
  const { execFile } = await import('node:child_process');
  const shell = (id, ...args) => new Promise(resolve => execFile(adb, ['-s', id, 'shell', ...args], { timeout: 8000, windowsHide: true, maxBuffer: 8 << 20 }, (error, stdout) => resolve(error ? null : stdout)));
  return {
    // The headset's own sensor says nobody wears it; this tells it somebody does, for as long as the measurement runs.
    keepAwake: async () => { const id = await serial(); if (id) await readers.putOn(id); },
    release: async () => { const id = await serial(); if (id) await readers.handBack(id); },
    free: async () => { const id = await serial(); return id ? freeMemoryMb(await shell(id, 'dumpsys', 'meminfo')) : null; },
  };
}

/**
 * The runner Debug Tests calls: asks the panel for one measured run, starts the test copy on the Quest over the cable with
 * nobody needing to wear it, reads each number as the app reports it, then asks the wearer for the three phrases.
 */
export async function voiceQuestCheck(run, io, { begin, wants }) {
  const { step, api, sleep, ask, reading, relaunch, advance, signal } = io;
  const { randomUUID } = await import('node:crypto');
  const runId = randomUUID().slice(0, 8), projects = [...new Set([run.project.id, run.id].filter(Boolean))];
  const readings = [], memory = {}, gaps = [];
  const quest = await questReads(run);
  begin('automatic');
  memory['Free memory before'] = await quest.free();
  await api(run.port, 'POST', '/api/app-measurements/request', { projects, run: runId });
  step(`starting ${run.label} on the Quest over the cable.`);
  const poll = async () => {
    const { readings: all } = await api(run.port, 'GET', `/api/app-measurements?project=${encodeURIComponent(run.project.id)}`);
    for (const next of all.slice(readings.length)) { readings.push(next); step(readingMessage(next)); reading({ part: 'measure', ...next }); }
  };
  const has = name => readings.some(item => item.name === name);
  const until = async (name, seconds) => {
    for (let waited = 0; waited < seconds && !has(name); waited++) { signal?.throwIfAborted(); await poll(); if (!has(name)) await sleep(1000); }
    await poll();
    return has(name);
  };
  // A Quest nobody wears may draw no frame: once the page itself reports, the launch wait ends and the readings go on.
  const undrawn = async () => {
    await poll();
    if (readings.length) return true;
    throw new Error(`The page did not load in ${NO_FRAME_WAIT_S} s, so nothing was measured.`);
  };
  let awake = null;
  try {
    awake = setInterval(() => { void quest.keepAwake(); }, KEEP_AWAKE_S * 1000); void quest.keepAwake();
    await relaunch(() => observeHeadset(run, { general: { inputs: ['hand', 'controller'] } }, api, sleep, step, async (read, settings, stop) => {
      const done = await until('Automatic part', AUTOMATIC_WAIT_S);
      memory['Free memory after load'] = has('Page memory after load') ? await quest.free() : null;
      if (!done) gaps.push(`The app did not finish its automatic readings in ${AUTOMATIC_WAIT_S} s.`);
      if (!wants('spoken') || stop.moved()) return;
      begin('spoken');
      const answer = await ask('In the headset, are you ready to say three phrases?', YES_NO, { question: 'In the headset, are you ready to say three phrases?' });
      if (!isYes(answer)) { gaps.push('The wearer did not start the spoken part.'); return; }
      await api(run.port, 'POST', '/api/app-measurements/request', { go: true });
      if (!await until('Spoken part', SPOKEN_WAIT_S)) gaps.push(`The spoken part did not finish in ${SPOKEN_WAIT_S} s.`);
    }, advance, 'App open', { undrawn, undrawnMs: NO_FRAME_WAIT_S * 1000 }));
  } finally {
    clearInterval(awake);
    await quest.release();
    await poll().catch(() => {});
    await api(run.port, 'DELETE', '/api/app-measurements/request').catch(() => {});
  }
  memory['Free memory after close'] = await quest.free();
  if (!readings.length) gaps.push('The app reported no reading. Open it again and press Play.');
  return { phases: [], results: voiceQuestResults(readings, memory), missing: gaps.map(text => ({ text })) };
}
