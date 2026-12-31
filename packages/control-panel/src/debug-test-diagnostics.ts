import os from 'node:os';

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
    if (/\[(?:package stderr|panel|host)\]|Diagnostic output from the launched child:/i.test(line)) return '[private process output omitted]';
    return diagnosticText(line.replace(/^Computer .* \| (?=Windows )/i, ''));
  }).join('\n');
}

export function legacyDiagnosticLog(text: string, observations: { question: string; answer: string }[]) {
  // Old logs appended whole transcripts, including lines with no recognizable path, name or address format.
  const transcript = /^(?:Panel lines of this run|host\.log of .*run|bench:hands report|Diagnostic output from the launched child)/mi.exec(text);
  const readings = new Map<string,Set<string>>();
  for (const {question,answer} of observations) {
    const prefix = `${question} `, answers = readings.get(prefix) ?? new Set<string>();
    answers.add(answer);
    readings.set(prefix,answers);
  }
  const questions = [...readings];
  const footer = [...text.matchAll(/^\[[\d:]+\] (?:The check stopped:|Finished\. Saved locally:)/gm)].at(-1);
  const tail = transcript && footer && footer.index > transcript.index ? text.slice(footer.index) : '';
  const kept = (transcript ? `${text.slice(0, transcript.index)}[private process output omitted]\n${tail}` : text).split('\n');
  return diagnosticLog(kept.map(line => {
    const question = questions.find(([prefix])=>line.startsWith(prefix));
    return question && !question[1].has(line.slice(question[0].length).trimEnd()) ? `${question[0]}[private observation omitted]` : line;
  }).join('\n'));
}
