#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { CHECKS, SCRIPT_FOLDER, numberOf, executeCheck, analyseTimeline, timelineReport } from './engine.mjs';
export * from './engine.mjs';
// The checks this script offers, each with its menu number. A Debug-only check keeps its number but is not offered here.
const LISTED = CHECKS.map((c, i) => ({ ...c, number: numberOf(c, i) })).filter(c => !c.debugOnly);
const ID_WIDTH = Math.max(...LISTED.map(c => c.id.length));

export const USAGE = [
  'Usage: pc-checks.cmd [check] [options]   (double-click for a menu)',
  `Checks: ${LISTED.map(c => `${c.number} ${c.id}`).join(', ')}`,
  '  --app <name>       the app to run (default: the app XR Build is running, else the one it ran last; the scene check runs Ascendis)',
  '  --part <id>        run one part (default: all steps)',
  '  --platform <id>    desktop, browser or headset for launch',
  '  --exe <path>       the installed Windows package executable for installed-package',
  '  --seconds <n>      how long hands or installed-package (default 60), or record, turn and tune (default 20) record, 10 to 600',
  '  --render <fps> --tracking <hz> --step <fps>   Sync render with tracking values for the sync check (default: the saved ones)',
  '  --port <n>         the XR Build panel port (default: XRB_PANEL_PORT, else the usual ports)',
  '                     headset-package uses an open development panel unless a port is named',
  '  --out <folder>     where the log goes (default: the folder of this script)',
  '  --file <export>    print the summary of a saved hand timeline export and stop',
  '  --list             list the checks',
].join('\n');

const VALUE_OPTIONS = new Set(['app', 'part', 'platform', 'exe', 'seconds', 'render', 'tracking', 'step', 'port', 'out', 'file']);
const NUMBER_RANGES = { seconds: [10, 600], render: [1, 240], tracking: [1, 240], step: [1, 120], port: [1, 65535] };

/**
 * Reads the words typed after pc-checks.cmd, or into its menu: a check (by name or menu number) and options.
 * Throws an Error whose message says what was wrong, for the menu to show before asking again.
 */
export function parseCommand(words) {
  const options = { check: null, app: null, exe: null, seconds: null, render: null, tracking: null, step: null, port: null, out: SCRIPT_FOLDER, file: null, list: false, help: false };
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word) continue;
    if (word === '--list') { options.list = true; continue; }
    if (word === '--help' || word === '-h' || word === '/?') { options.help = true; continue; }
    const option = /^--([a-z]+)(?:=(.*))?$/.exec(word);
    if (option) {
      const [, name, inline] = option;
      if (!VALUE_OPTIONS.has(name)) throw new Error(`Unknown option --${name}.`);
      const value = inline ?? words[++i];
      if (value === undefined || value === '') throw new Error(`--${name} needs a value.`);
      if (name in NUMBER_RANGES) {
        const [low, high] = NUMBER_RANGES[name], number = Number(value);
        if (!Number.isInteger(number) || number < low || number > high) throw new Error(`--${name} must be a whole number from ${low} to ${high}.`);
        options[name] = number;
      } else options[name] = name === 'out' || name === 'file' ? path.resolve(value) : value;
      continue;
    }
    if (options.check) throw new Error(`Choose one check; got ${options.check} and ${word}.`);
    const byNumber = /^\d+$/.test(word) ? LISTED.find(c => c.number === Number(word)) : undefined;
    const check = byNumber ?? LISTED.find(c => c.id === word.toLowerCase());
    if (!check) throw new Error(`There is no check ${word}. Choose ${LISTED.map(c => `${c.number} (${c.id})`).join(', ')}.`);
    options.check = check.id;
  }
  const tuning = [options.render, options.tracking, options.step];
  if (tuning.some(v => v !== null) && tuning.some(v => v === null)) throw new Error('--render, --tracking and --step go together.');
  if (tuning.some(v => v !== null) && options.check && options.check !== 'sync') throw new Error('--render, --tracking and --step apply to the sync check only.');
  if (options.seconds !== null && options.check && !['hands', 'record', 'turn', 'tune', 'installed-package'].includes(options.check)) throw new Error('--seconds applies to the hands, record, turn, tune and installed-package checks only.');
  if (options.exe !== null && options.check && options.check !== 'installed-package') throw new Error('--exe applies to the installed-package check only.');
  if (options.check === 'installed-package' && (options.app || options.port || options.file)) throw new Error('Use --exe with installed-package, not --app, --port or --file.');
  return options;
}

const interactive = () => process.env.XRB_PC_CHECKS_UNATTENDED !== '1' && process.stdin.isTTY;

async function askForInstalledExe(signal) {
  if (!interactive()) throw new Error('Name the installed executable with --exe <path>.');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question('Drag the installed .exe into this window, or type its full path, then press Enter: ', { signal });
    return answer.trim().replace(/^"(.*)"$/, '$1');
  } finally { rl.close(); }
}

/** Asks which app to run when XR Build runs none and ran none since it opened. */
async function askForApp(projects) {
  const names = projects.map(project => project.manifest?.name || project.name || project.id);
  if (!interactive() || !projects.length) throw new Error(`XR Build is running no app and ran none since it opened, so name one with --app <name>. Apps: ${names.join(', ') || 'none'}.`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('\nXR Build is running no app and ran none since it opened. Which app should the check run?');
    names.forEach((name, i) => console.log(`  ${i + 1}  ${name}`));
    for (;;) {
      const answer = (await rl.question('Type its number and press Enter: ')).trim();
      const project = projects[Number(answer) - 1];
      if (/^\d+$/.test(answer) && project) return { project, label: names[Number(answer) - 1], why: 'chosen from the list' };
    }
  } finally { rl.close(); }
}

/** Shows the checks and reads one typed line; its words join any given after pc-checks.cmd. */
async function chooseFromMenu(argv) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('XR Build PC checks. Each check asks you to move a hand and writes its log beside this script. A check');
    console.log('that runs a panel app uses the one XR Build is running or ran last, unless you add --app <name>.\n');
    LISTED.forEach(c => console.log(`  ${c.number}  ${c.id.padEnd(ID_WIDTH)} ${c.title}: ${c.about(c.seconds)} (about ${c.minutes} min)`));
    console.log('');
    for (;;) {
      const answer = await rl.question('Type the number an agent gave you (and any options it gave) and press Enter: ');
      try {
        const words = (answer.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []).map(word => word.replaceAll('"', ''));
        const options = parseCommand([...argv, ...words]);
        if (options.check) return options;
        console.log('Type a check number, such as 1.');
      } catch (error) { console.log(error.message); }
    }
  } finally { rl.close(); }
}

/**
 * Opens Explorer with the log selected. After a stop it waits for Enter first: Explorer opens in front of the window, and
 * a window behind Explorer, waiting with the reason, looked as if it had closed.
 */
async function showFiles(files, { stopped = false } = {}) {
  if (process.env.XRB_PC_CHECKS_UNATTENDED === '1' || process.platform !== 'win32') return;
  if (stopped && interactive()) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try { await rl.question('\nPress Enter to open the folder with this file. '); } finally { rl.close(); }
  }
  spawn('explorer.exe', [`/select,"${files[0]}"`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
}

export async function runCheck(options) {
  const controller = new AbortController();
  const stop = () => controller.abort(new Error('The check was interrupted.'));
  const signals = ['SIGINT', 'SIGHUP', 'SIGBREAK'];
  for (const signal of signals) process.on(signal, stop);
  try {
    return await executeCheck(options, {
      signal: controller.signal, chooseApp: askForApp, chooseExe: askForInstalledExe,
      answer: interactive() ? async (question, choices, signal) => {
        const input = readline.createInterface({ input: process.stdin, output: process.stdout });
        try { return (await input.question(`${question} (${choices.join(' / ')})> `, { signal })).trim(); }
        finally { input.close(); }
      } : undefined,
    });
  } finally { for (const signal of signals) process.off(signal, stop); }
}

async function main(argv) {
  let options;
  try { options = parseCommand(argv); }
  catch (error) { console.error(`${error.message}\n\n${USAGE}`); return 2; }
  if (options.help) { console.log(USAGE); return 0; }
  if (options.list) { LISTED.forEach(c => console.log(`${c.number} ${c.id}: ${c.title}, ${c.about(c.seconds)}`)); return 0; }
  if (options.file) {
    const trace = JSON.parse(fs.readFileSync(options.file, 'utf8'));
    console.log(timelineReport(analyseTimeline(trace), trace.meta?.app ?? path.basename(options.file)));
    return 0;
  }
  if (!options.check) {
    if (!interactive()) { console.error(`Name a check.\n\n${USAGE}`); return 2; }
    options = await chooseFromMenu(argv);
  }
  try {
    const files = await runCheck(options);
    await showFiles(files);
    return 0;
  } catch (error) {
    if (!error.logged) { console.error(`Stopped: ${error.message}`); return 1; }
    await showFiles(error.files, { stopped: true });
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));
