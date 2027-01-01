// The log of one PC check run: its file name, the lines the person and the file get, and how a shared log names files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const pad2 = n => String(n).padStart(2, '0');
/** Local time, safe in a file name: 2026-12-22-201157. */
export function fileStamp(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
}

/** The log of one run, named by its check and start time, in the output folder (this script's folder by default). */
export function logFileFor(check, outFolder, startedAt) {
  return path.join(outFolder, `pc-check-${check}-${fileStamp(startedAt)}.txt`);
}

// ---------------------------------------------------------------------------------------------------------------
// The log: every line goes to the console and to the file at once, so a run that stops halfway still leaves its log.

export class RunLog {
  constructor(file) {
    this.file = file;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
    this.progressShown = false;
  }
  /** A line for the person and the log. */
  say(text = '') { this.endProgress(); console.log(fitConsole(text)); this.write(text); }
  /** A line for the log only, such as collected log files. */
  record(text = '') { this.write(text); }
  /** A line the console rewrites in place (a countdown); the log keeps one copy of it every 10 s. */
  progress(text, keep) {
    process.stdout.write(`\r${text.padEnd(79)}`);
    this.progressShown = true;
    if (keep) this.write(`[${clock()}] ${text}`);
  }
  endProgress() { if (this.progressShown) { process.stdout.write('\n'); this.progressShown = false; } }
  /** Removes the progress line from the window, for a step whose next line says the same with its time. */
  clearProgress() { if (this.progressShown) { process.stdout.write(`\r${' '.repeat(79)}\r`); this.progressShown = false; } }
  write(text) { fs.appendFileSync(this.file, `${text}\n`); }
}

/** Breaks lines at spaces to fit the window, which would otherwise split words; the log keeps whole lines. */
function fitConsole(text) {
  const width = process.stdout.isTTY ? (process.stdout.columns || 80) - 1 : 0;
  if (width < 20) return text;
  return text.split('\n').map(line => {
    const parts = [];
    let rest = line;
    while (rest.length > width) {
      const cut = rest.lastIndexOf(' ', width);
      if (cut <= 0) break; // one word longer than the window, such as a folder path: the window wraps it
      parts.push(rest.slice(0, cut));
      rest = rest.slice(cut + 1);
    }
    parts.push(rest);
    return parts.join('\n');
  }).join('\n');
}

export const clock = () => new Date().toTimeString().slice(0, 8);
/** A Debug Tests log is shared as it is: it names its run folder from the person's folder, never by their user name. */
export function shownPath(file, ownedOnly, home = process.env.USERPROFILE || os.homedir()) {
  if (!ownedOnly) return file;
  const relative = path.relative(home, file);
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative) ? path.join('%USERPROFILE%', relative) : path.basename(file);
}
