// The Voice microphone check (Debug Tests only; docs/pc-checks.md): the chosen app, a Voice Assistant app, runs on the Quest
// and the wearer says what its status line reads and whether spoken words reached it. Only the wearer can hear the room.
import { observeHeadset } from './immersive.mjs';

/** What each step asks, in order. The answers are kept in the report; the log holds the session each was asked in. */
export const VOICE_STEPS = [
  { label: 'Microphone', question: 'Allow the microphone if the headset asks. What does the status line under the panel say?', choices: ['Listening', 'Microphone refused', 'Loading speech models', 'Could not tell'], display: { question: 'Allow the microphone: what does the status line say?' } },
  { label: 'Speech', question: 'Say "continue" aloud. Do the words appear under the status line, and does the app go to the next step?', choices: ['Words shown and it moved on', 'Words shown, nothing happened', 'Nothing heard', 'Could not tell'], display: { question: 'Say "continue": do the words show and the app move on?' } },
  { label: 'Push to talk', question: 'Hold the V key or the microphone button on the panel and say "go back". Did it go back while you held it?', choices: ['Went back', 'Words shown, nothing happened', 'Nothing heard', 'Could not tell'], display: { question: 'Hold V and say "go back": did it go back while you held it?' } },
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
  step(`starting ${run.label} on the Quest over the cable. Put on the headset, allow the microphone when it asks and answer each question.`);
  return { phases: [], results: voiceResults(await collectVoice(run, io)) };
}
