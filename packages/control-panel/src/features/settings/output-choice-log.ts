type Mode = 'mr' | 'vr';
type Choice = { mode: Mode; requestId: string; document: string; at: number; readAt?: number };

/**
 * One panel log line per Output choice, written when the choice resolves, so a log from a headset that did not switch
 * names the way the choice was lost. No line after a click means the click never left the panel.
 */
export class OutputChoiceLog {
  private choice: Choice | null = null;
  private status: { at: number; frameAgeMs: number | null; hidden: boolean } | null = null;

  private readonly write: (line: string) => void;
  private readonly now: () => number;

  constructor(write: (line: string) => void, now: () => number = Date.now) { this.write = write; this.now = now; }

  private seconds(ms: number): string { return `${(Math.max(0, ms) / 1000).toFixed(1)} s`; }
  private readonly lines: { at: number; line: string }[] = [];

  private emit(line: string): void {
    this.lines.push({ at: this.now(), line });
    if (this.lines.length > 100) this.lines.shift();
    this.write(line);
  }

  /** The lines written since `at`, kept past the end of a run so a Debug test report can carry them. */
  since(at: number): { at: number; line: string }[] { return this.lines.filter(entry => entry.at >= at); }

  private line(choice: Choice, text: string): void { this.emit(`[Headset] Output ${choice.mode.toUpperCase()} ${text}`); }

  /** A newer choice replaces one still unresolved; the older one never got an answer. */
  chosen(mode: Mode, requestId: string, document: string): void {
    if (this.choice && this.choice.requestId !== requestId) this.line(this.choice, 'replaced by a newer choice');
    this.choice = { mode, requestId, document, at: this.now() };
  }

  refused(mode: Mode, reason: string): void { this.emit(`[Headset] Output ${mode.toUpperCase()} refused (409): ${reason}`); }

  pageStatus(frameAgeMs: number | null, hidden: boolean): void { this.status = { at: this.now(), frameAgeMs, hidden }; }

  /** The headset page read the choice from the panel. */
  read(requestId: string, document: string): void {
    const choice = this.choice;
    if (choice && choice.requestId === requestId && choice.document === document && choice.readAt === undefined) choice.readAt = this.now();
  }

  /** The panel replaced the choice with a check because no answer came. */
  replaced(requestId: string | undefined): void {
    const choice = this.choice;
    if (!choice || choice.requestId !== requestId) return;
    const now = this.now(), status = this.status;
    const read = choice.readAt === undefined ? 'headset never read the choice' : `headset read the choice ${this.seconds(now - choice.readAt)} ago`;
    const frame = !status ? 'no report of the last tracked frame' : status.frameAgeMs === null ? 'no tracked frame yet' : `last tracked frame ${this.seconds(status.frameAgeMs + now - status.at)} ago`;
    this.line(choice, `replaced by a check after ${this.seconds(now - choice.at)}; ${read}, ${frame}${status?.hidden ? ', session hidden' : ''}`);
    this.choice = null;
  }

  confirmed(requestId: string, mode: Mode): void {
    const choice = this.choice;
    if (!choice || choice.requestId !== requestId) return;
    this.line(choice, mode === choice.mode ? `confirmed by the headset in ${this.seconds(this.now() - choice.at)}` : `answered as ${mode.toUpperCase()} by the headset after ${this.seconds(this.now() - choice.at)}`);
    this.choice = null;
  }

  /**
   * The headset page that owned the choice is gone. No document at all means the page stopped drawing with no new page
   * behind it (its lease ran out or its session ended); only a different document is a reload.
   */
  observeDocument(document: string | undefined): void {
    if (!this.choice || this.choice.document === document) return;
    this.line(this.choice, document === undefined ? 'lost: the headset stopped drawing' : 'lost: the headset page reloaded');
    this.choice = null;
  }

  clear(): void { this.choice = null; this.status = null; }
}
