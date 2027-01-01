// The panel's in-memory activity history: short structured lines from parts of the panel that have no log of their
// own (Hands sessions, the Hands page's viewer and mesh layers). The console on every page lists them beside the
// app's run log. Nothing is written to disk; a restart starts empty.

/** Sources a line may name. The console shows each as a filter chip. */
export const ACTIVITY_SOURCES = Object.freeze(['hands', 'panel'] as const);
export type ActivitySource = typeof ACTIVITY_SOURCES[number];
export const ACTIVITY_LEVELS = Object.freeze(['info', 'warn', 'err'] as const);
export type ActivityLevel = typeof ACTIVITY_LEVELS[number];
export interface ActivityEntry { id: number; time: number; source: ActivitySource; level: ActivityLevel; text: string }

/** Entries kept; the oldest go first. */
export const ACTIVITY_KEEP = 1000;
/** Longest text kept for one line; longer text is cut. */
export const ACTIVITY_TEXT_MAX = 2000;

export class ActivityRejected extends Error {}

/** Checks a line sent by a page: a known source and level and non-empty text. Throws ActivityRejected otherwise. */
export function validActivity(body: unknown): { source: ActivitySource; level: ActivityLevel; text: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ActivityRejected('activity must be an object');
  const { source, level = 'info', text } = body as Record<string, unknown>;
  if (typeof source !== 'string' || !(ACTIVITY_SOURCES as readonly string[]).includes(source)) throw new ActivityRejected(`source must be one of ${ACTIVITY_SOURCES.join(', ')}`);
  if (typeof level !== 'string' || !(ACTIVITY_LEVELS as readonly string[]).includes(level)) throw new ActivityRejected(`level must be one of ${ACTIVITY_LEVELS.join(', ')}`);
  if (typeof text !== 'string' || !text.trim()) throw new ActivityRejected('text must be a non-empty string');
  return { source: source as ActivitySource, level: level as ActivityLevel, text: text.trim().slice(0, ACTIVITY_TEXT_MAX) };
}

/** What an extension may add to the activity history: a line under the panel's own source, while the extension is loaded. */
export interface PanelActivityV1 { readonly version: 1; append(text: string, level?: ActivityLevel): void }

/** A bounded history. `onEntry` hears every appended line (the panel sends it to open pages). */
export class ActivityLog {
  private entries: ActivityEntry[] = [];
  private next = 1;
  private readonly onEntry: (entry: ActivityEntry) => void;
  private readonly keep: number;
  private readonly now: () => number;
  constructor(onEntry: (entry: ActivityEntry) => void = () => {}, keep = ACTIVITY_KEEP, now: () => number = Date.now) {
    this.onEntry = onEntry; this.keep = keep; this.now = now;
  }

  /** Adds a line unless it repeats the previous line of the same source word for word. Returns the entry, or null. */
  append(line: { source: ActivitySource; level?: ActivityLevel; text: string }): ActivityEntry | null {
    const { source, level, text } = validActivity(line);
    const previous = this.entries.findLast(entry => entry.source === source);
    if (previous && previous.text === text && previous.level === level) return null;
    const entry: ActivityEntry = { id: this.next++, time: this.now(), source, level, text };
    this.entries.push(entry);
    if (this.entries.length > this.keep) this.entries.splice(0, this.entries.length - this.keep);
    this.onEntry(entry);
    return entry;
  }

  list(): ActivityEntry[] { return this.entries.map(entry => ({ ...entry })); }

  clear(): void { this.entries = []; }
}
