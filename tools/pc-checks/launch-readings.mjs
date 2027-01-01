// What the App launch test (docs/pc-checks.md) reads from the PC by itself on Browser and Desktop, so its report alone
// names why a launch failed. This module reads the PC and writes the raw answers as plain lines; launch-steps.mjs
// takes the readings during each step.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const FOLDER = path.dirname(fileURLToPath(import.meta.url));
const PROBE = path.join(FOLDER, 'launch-probe.ps1');
const MONITOR_LIST = path.join(FOLDER, '../../packages/control-panel/src/list-monitors.ps1');
const run = promisify(execFile);

async function powershell(args, timeout = 30000) {
  try { return (await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ...args], { encoding: 'utf8', timeout, windowsHide: true })).stdout; }
  catch { return null; }
}
const json = text => { try { return JSON.parse(String(text).trim()); } catch { return null; } };

/** Raw readings: each is the PC's own JSON answer, or null when it could not be read. */
export const readElevation = async () => json(await powershell([PROBE, 'elevation']));
export const readLeftovers = async () => json(await powershell([PROBE, 'leftovers']))?.processes ?? null;
export const readWindows = async pids => json(await powershell([PROBE, 'windows', '-Pids', pids.join(',')]))?.windows ?? null;
export const readMonitorList = async () => { const list = json(await powershell([MONITOR_LIST])); return Array.isArray(list) ? list : null; };

/** The screen the saved choice names among the panel's screen options: `primary`, or the option that holds the saved slot. */
export function chosenMonitor(saved, options) {
  if (!Array.isArray(options)) return null;
  if (saved === undefined || saved === null || saved === 'primary') return options.find(o => o.primary) ?? null;
  return options.find(o => o.slots?.includes(saved)) ?? null;
}

const ms = n => `${Math.round(n).toLocaleString('en-US')} ms`;
const TOKEN = { full: 'elevated, Windows account control on', limited: 'not elevated', default: 'no split token' };

export function elevationLine(reading) {
  if (!reading) return 'XR Build runs as administrator: not read (the PC did not answer).';
  return `XR Build runs as administrator: ${reading.admin ? 'yes' : 'no'}; token elevation type: ${reading.elevationType} (${TOKEN[reading.elevationType] ?? 'not read'}).`;
}

/**
 * The monitor line: the screen chosen and the one the window opened on.
 * `list` is the PC's numbered screens (index, device, name, primary); `windows` the app's visible windows with their screens.
 */
export function monitorLine(chosen, windows, list) {
  const named = device => {
    const entry = list?.find(m => String(m.device).toUpperCase() === String(device).toUpperCase());
    return entry ? `${entry.name} (${device}${entry.primary ? ', primary' : ''})` : device;
  };
  const wanted = chosen ? `${chosen.name}${chosen.primary ? ' (primary)' : ''}, number ${chosen.index + 1}` : 'not read';
  if (windows === null) return `Monitor chosen: ${wanted}. Window opened on: not read.`;
  if (!windows.length) return `Monitor chosen: ${wanted}. Window opened on: no visible window.`;
  const devices = [...new Set(windows.map(w => w.device))];
  const target = chosen && list?.find(m => m.index === chosen.index)?.device;
  const verdict = !target ? '' : devices.every(d => d.toUpperCase() === target.toUpperCase()) ? ' It is the chosen monitor.' : ' It is not the chosen monitor.';
  return `Monitor chosen: ${wanted}. Window opened on: ${devices.map(named).join(' and ')}.${verdict}`;
}

/** Each launch step with the time since the press, in the order they happened. */
export function stepLine(marks) {
  if (!marks.length) return 'Launch steps: none were reached.';
  return `Launch steps: ${marks.map(m => `${m.name} ${ms(m.at)}`).join(', ')}.`;
}

/** The result: running, or the refusal's reason, the exit code and the last lines (each cut at 200 characters, as a host command line is long). `failure` is {reason, exitCode?, lines?}. */
export function resultLine(failure) {
  if (!failure) return 'Result: running.';
  const code = failure.exitCode === null || failure.exitCode === undefined ? '' : ` Exit code ${failure.exitCode}.`;
  const lines = failure.lines?.length ? ` Last lines: ${failure.lines.slice(-5).map(line => line.length > 200 ? `${line.slice(0, 200)}...` : line).join(' | ')}` : '';
  return `Result: refused. ${failure.reason}${/[.!?]$/.test(failure.reason) ? '' : '.'}${code}${lines}`;
}

/** Processes the app left after Stop: the PC's list now less the list from before the launch. */
export function leftoverLine(before, after) {
  if (!before || !after) return 'After Stop: not read (the PC did not list its processes).';
  const known = new Set(before.map(p => p.pid)), left = after.filter(p => !known.has(p.pid));
  if (!left.length) return 'After Stop: no app process is left.';
  return `After Stop: ${left.length} app process${left.length === 1 ? '' : 'es'} left: ${left.map(p => `${p.name} (pid ${p.pid})`).join(', ')}.`;
}

/** The report lines of one launch, in the order a reader needs them to diagnose a failure. */
export function launchLines({ label, platform, elevation, chosen, windows, list, marks, failure, before, after }) {
  return [
    `${label} on ${platform}:`,
    ...[elevationLine(elevation), monitorLine(chosen, windows, list), stepLine(marks), resultLine(failure), leftoverLine(before, after)].map(line => `  ${line}`),
  ];
}
