import os from 'node:os';

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const privateNames = [...new Set([os.hostname(), process.env.USERNAME, process.env.USER].filter(name => !!name))];
const privateName = privateNames.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${privateNames.map(escape).join('|')})(?![\\p{L}\\p{N}_])`, 'giu') : null;

export function diagnosticText(text) {
  const redacted = text.replace(/https?:\/\/[^\s"'<>]+/gi, '[address omitted]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[address omitted]')
    .replace(/\b[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b/gi, '[account omitted]')
    // Bare Windows paths may contain spaces. When there is no quoting boundary, do not guess where the path ends.
    .replace(/(["'])(?:[a-z]:[\\/]|\\\\|\/(?!api\/))[^\r\n]*?\1/gi, '$1[path omitted]$1')
    .replace(/(?<![\w])(?:[a-z]:[\\/]|\\\\|\/(?!api\/)[\w.~+-]+\/)[^\r\n"'<>]*/gi, '[path omitted]');
  return privateName ? redacted.replace(privateName, '[name omitted]') : redacted;
}
