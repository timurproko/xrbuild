import { diagnosticText } from '@xr-build/pc-checks/diagnostics';
export { diagnosticText } from '@xr-build/pc-checks/diagnostics';

export function diagnosticLog(text: string): string {
  return text.split('\n').map(line => {
    if (!line.startsWith('Package job line: ') && /\[(?:package stderr|panel|host)\]|Diagnostic output from the launched child:/i.test(line)) return '[private process output omitted]';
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
