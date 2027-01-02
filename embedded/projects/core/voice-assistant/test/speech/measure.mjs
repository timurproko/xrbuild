// Word error and latency of the speech pipeline on the recorded clips, in the same pipeline the app runs. Run it directly
// (`npx tsx test/speech/measure.mjs`) for the table the pull request quotes; the speech test asserts its bars.
import { CLIPS } from './manifest.mjs';
import { clip, speak, speechFiles, speechRig } from './support.mjs';

// The recogniser writes "70%" where the clip says "70 percent" in each language: both are the same words.
const PERCENT = /^(percent|процентов|відсотків|procent|prozent)$/;
// A number the recogniser spells out (and the languages decline) is the digit the clip says: "7" is also "seven", "сім", "siódmą".
const SEVEN = /^(7|seven|семь|сім|siedem|siódmą|siódmy|sieben|siebten)$/;
const words = text => text.toLowerCase().replace(/[.,!?;:"'’«»]/g, ' ').replace(/%/g, ' %').split(/\s+/).filter(Boolean).map(word => PERCENT.test(word) ? '%' : SEVEN.test(word) ? '7' : word);

/** Word error rate: word edits between what was said and what was heard, over the words said. */
export function wordErrors(said, heard) {
  const a = words(said), b = words(heard);
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return { edits: d[a.length][b.length], count: a.length };
}

/** Plays every clip of each language into its own pipeline, in order, as a person would speak them one after another. */
export async function measure({ languages = ['en', 'ru', 'uk', 'pl', 'de'], accuracy = 'standard', perLanguage = Infinity } = {}) {
  const files = await speechFiles();
  const rows = [];
  for (const language of languages) {
    const rig = await speechRig({ files, settings: { accuracy, spoken: 'auto' } });
    for (const entry of CLIPS.filter(c => c.language === language).slice(0, perLanguage)) {
      const before = rig.turns.length;
      await speak(rig.controller, clip(entry.file));
      const heard = rig.turns.slice(before).map(e => e.turn?.text ?? e.text).join(' ');
      const last = rig.turns.at(-1)?.turn;
      rows.push({ ...entry, heard, turns: rig.turns.length - before, refused: rig.turns.slice(before).some(e => e.type === 'refused'), detected: last?.language, timing: last?.timing, ...wordErrors(entry.text, heard) });
    }
    rig.controller.dispose();
  }
  return rows;
}

const mean = list => list.reduce((a, b) => a + b, 0) / (list.length || 1);
export function summarize(rows) {
  return [...new Set(rows.map(r => r.language))].map(language => {
    const own = rows.filter(r => r.language === language), timed = own.filter(r => r.timing);
    return {
      language, clips: own.length, wer: own.reduce((a, r) => a + r.edits, 0) / own.reduce((a, r) => a + r.count, 0),
      languageRight: own.filter(r => r.detected === language).length / own.length,
      oneTurn: own.filter(r => r.turns === 1).length / own.length,
      endWait: mean(timed.map(r => r.timing.endOfTurnAt === null ? 0 : (r.timing.audioSeconds - r.timing.endOfTurnAt) * 1000)),
      asrMs: mean(timed.map(r => r.timing.asrMs)), lidMs: mean(timed.map(r => r.timing.lidMs)), afterEndMs: mean(timed.map(r => r.timing.afterEndMs)),
    };
  });
}

if (process.argv[1]?.endsWith('measure.mjs')) {
  const rows = await measure({ accuracy: process.env.ACCURACY ?? 'standard' });
  for (const r of rows) if (r.edits) console.log(`  ${r.file}: said "${r.text}" heard "${r.heard}" (${r.detected})`);
  console.log('| Language | Clips | Word error | Language right | One turn | After end of speech (ms) | Recognition (ms) | Language (ms) |\n|---|---|---|---|---|---|---|---|');
  for (const s of summarize(rows)) console.log(`| ${s.language} | ${s.clips} | ${(s.wer * 100).toFixed(1)}% | ${(s.languageRight * 100).toFixed(0)}% | ${(s.oneTurn * 100).toFixed(0)}% | ${s.afterEndMs.toFixed(0)} | ${s.asrMs.toFixed(0)} | ${s.lidMs.toFixed(0)} |`);
}
