import os from 'node:os';
import { catalog } from '@xr-build/pc-checks/engine';
import type { CheckRun } from '../ui/shared/models/debug-tests.ts';

const checks = catalog();
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const privateNames = [...new Set([os.hostname(), process.env.USERNAME, process.env.USER].filter((name): name is string => !!name))];
const privateName = privateNames.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${privateNames.map(escape).join('|')})(?![\\p{L}\\p{N}_])`, 'giu') : null;

export function diagnosticText(text: string): string {
  const redacted = text.replace(/https?:\/\/[^\s"'<>]+/gi, '[address omitted]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[address omitted]')
    .replace(/\b[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b/gi, '[account omitted]')
    // Bare Windows paths may contain spaces. When there is no quoting boundary, do not guess where the path ends.
    .replace(/(["'])(?:[a-z]:[\\/]|\\\\|\/(?!api\/))[^\r\n]*?\1/gi, '$1[path omitted]$1')
    .replace(/(?<![\w])(?:[a-z]:[\\/]|\\\\|\/(?!api\/)[\w.~+-]+\/)[^\r\n"'<>]*/gi, '[path omitted]');
  return privateName ? redacted.replace(privateName, '[name omitted]') : redacted;
}

export function diagnosticLog(text: string): string {
  return text.split('\n').map(line => {
    if (/^Computer .* \| Windows /i.test(line)) return line.replace(/^Computer .* \| /, '');
    if (/\[(?:package stderr|panel|host)\]|Diagnostic output from the launched child:/i.test(line)) return '[private process output omitted]';
    return diagnosticText(line);
  }).join('\n');
}

export function legacyDiagnosticLog(text: string) {
  // Old logs appended whole transcripts, including lines with no recognizable path, name or address format.
  const transcript = /^(?:Panel lines of this run|host\.log of .*run|bench:hands report|Diagnostic output from the launched child)/mi.exec(text);
  return diagnosticLog(transcript ? `${text.slice(0, transcript.index)}[private process output omitted]\n` : text);
}

export function reportResult(run: CheckRun, events: { stage: string }[]) {
  const selected = (checks.find(check => check.id === run.check)?.parts ?? []).filter(part => run.part === 'all' || part.id === run.part);
  const ended = run.outcome === 'stopped' || run.outcome === 'failed' || run.outcome === 'interrupted' ? run.outcome : null;
  const began = new Set(events.filter(event => event.stage.startsWith('part:')).map(event => event.stage.slice(5)));
  const steps = selected.map(part => ({ name: part.name, outcome: part.id === run.current && ended && !run.completed.includes(part.id) ? ended
    : run.completed.includes(part.id) ? 'recorded' : began.has(part.id) ? 'incomplete' : 'not run' }));
  const reason = run.outcome === 'stopped' ? (run.stopRequested ? 'Stopped by the person running the test.' : 'The test was stopped.')
    : run.outcome === 'recorded' ? null : diagnosticText(run.instruction);
  const during = ended ? selected.find(part => part.id === run.current)?.name ?? run.preparation?.steps[run.preparation.current] ?? 'Preparation' : null;
  return { ...(during ? { during } : {}), ...(reason ? { reason } : {}), steps };
}
