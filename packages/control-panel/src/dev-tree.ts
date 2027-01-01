// Tracks the processes a Dev server starts and ends them all on Stop, each through a handle checked against the start time first seen.
import type { ChildProcess } from 'node:child_process';
import { processSnapshot, findDescendants, fileTimeOf, endProcessByIdentity, UNBOUND_ROOT, sleep } from './host-process.ts';

export interface DevTree { child: ChildProcess; since: bigint; deadline?: number; root: bigint | null; members: Map<number, bigint>; unknown: boolean; ending?: boolean; inflight: Promise<void> | null; next: Promise<void> | null; timer?: ReturnType<typeof setInterval>; look: (fresh?: boolean) => Promise<void> }

const STOP_UNCONFIRMED = 'Stop could not confirm the end of ';

/** What the tracker needs from its runner. */
export interface DevTreeHost { log(line: string): void; alive(pid: number): boolean }

export class DevTrees {
  private readonly host: DevTreeHost;
  constructor(host: DevTreeHost) { this.host = host; }
  /** Replaceable in tests. */
  confirmMs = 5_000;
  clock = () => Date.now();
  snapshot: typeof processSnapshot = processSnapshot;
  endProcess: typeof endProcessByIdentity = endProcessByIdentity;
  /** Ends the Dev root through the child handle the runner holds. */
  endRoot: (child: ChildProcess) => boolean = child => child.kill('SIGKILL');
  unconfirmed(failure: string): string { this.host.log(`[panel] ${failure}`); return failure; }
  async stillRunning(pids: number[], until = Date.now() + this.confirmMs): Promise<number[]> {
    let alive = pids.filter(p => this.host.alive(p));
    while (alive.length && Date.now() <= until) { await sleep(50); alive = alive.filter(p => this.host.alive(p)); }
    return alive;
  }
  /** Throws unless the preview browser is shown ended and its exit (which registers its profile cleanup) reported. */
  async previewGone(pid: number, exited: Promise<unknown>): Promise<void> {
    const alive = await this.stillRunning([pid]);
    if (alive.length) throw new Error(`${STOP_UNCONFIRMED}${this.unconfirmed(`the preview browser (pid ${alive.join(', ')}) was still running ${this.confirmMs / 1000} s after it was ended`)}`);
    if (!await Promise.race([exited.then(() => true), sleep(1_000).then(() => false)])) throw new Error(`${STOP_UNCONFIRMED}${this.unconfirmed('the preview browser (its exit was not reported, so its profile cleanup could not be joined)')}`);
  }
  /** Runs a Stop, then reports it together with what the Dev retirements could not confirm ended, even when the rest of the shutdown failed. */
  async combine(stop: () => Promise<void>): Promise<void> {
    const failures: string[] = [];
    let other: Error | null = null;
    try { await stop(); } catch (error) {
      const message = (error as Error)?.message ?? String(error);
      if (message.startsWith(STOP_UNCONFIRMED)) failures.push(message.slice(STOP_UNCONFIRMED.length)); else other = error instanceof Error ? error : new Error(message);
    }
    failures.push(...await this.drain());
    if (other && !failures.length) throw other;
    if (failures.length) throw new Error(`${other ? `${other.message}; ` : ''}${STOP_UNCONFIRMED}${failures.join('; ')}`);
  }
  /** Ends the Dev tree of `pid` in the background; Stop answers only once each has ended, and fails if a process survived. */
  retire(pid: number, rootGone = false): void {
    const kill = this.end(pid, rootGone).then(failure => { if (failure) this.devFailures.push(failure); }).finally(() => { this.devKills.delete(kill); });
    this.devKills.add(kill);
  }
  /** Waits for every retirement and returns what they could not confirm ended. */
  private async drain(): Promise<string[]> {
    while (this.devKills.size) await Promise.allSettled([...this.devKills]);
    return this.devFailures.splice(0);
  }
  /**
   * Ends the Dev server: the root through the child handle held, every other member through a handle checked against its first-seen start time. Resolves with what was still running after the bound, or null.
   */
  async end(pid: number, rootGone = false): Promise<string | null> {
    const tree = this.devTrees.get(pid);
    // One deadline covers the last read, the kills and the wait for exit, so an inconclusive cleanup is reported instead of piling up.
    const until = Date.now() + this.confirmMs;
    if (tree) {
      tree.ending = true; tree.deadline = until; clearInterval(tree.timer);
      // A last look while the root still stands sees the whole chain; one that does not answer in time leaves the membership uncertain.
      const looked = await this.within(tree.look(true).then(() => true), until);
      if (!looked) tree.unknown = true;
    }
    // The root is ended through the child handle this runner holds (never by number), so its id cannot have passed to another program.
    const held = !!tree && this.handleHeld(tree);
    let rootOpen = false;
    if (tree && held) {
      const exited = new Promise<boolean>(resolve => tree.child.once('exit', () => resolve(true)));
      let sent = false;
      try { sent = this.endRoot(tree.child); } catch { sent = false; }
      if (!sent || await this.within(exited, until) !== true) rootOpen = true;
    } else if (!tree && !rootGone) rootOpen = true;
    this.devTrees.delete(pid);
    let unverified = false;
    const alive: number[] = [];
    // Known descendants are ended next, each through a handle checked against the start time first seen.
    if (tree) {
      const survivors = await this.endMembers(tree, until);
      if (survivors === null) unverified = true; else alive.push(...survivors);
    }
    // Commands given up at the deadline are still awaited for their own end (each carries a timeout), so none runs on after Stop answers.
    const late = this.abandoned.splice(0);
    if (late.length) await Promise.race([Promise.allSettled(late), sleep(this.confirmMs)]);
    if (alive.length) return this.unconfirmed(`the Dev server (pid ${alive.join(', ')}) was still running ${this.confirmMs / 1000} s after it was ended`);
    if (unverified) return this.unconfirmed(`the Dev server's process tree (root ${pid}; the process list could not be read, so its processes could not be confirmed ended)`);
    // A root never seen in a process list has no start time to bind to, so who descends from it cannot be told.
    if (tree && tree.root === null) return this.unconfirmed(`the Dev server's process tree (root ${pid} was never seen in a process list, so which processes are its own is unknown)`);
    if (tree?.unknown) return this.unconfirmed(`the Dev server's process tree (root ${pid}; a look at its processes failed or found one whose parent was gone, so some may not have been found)`);
    if (rootOpen) return this.unconfirmed(`the Dev server (root pid ${pid}) could not be shown ended through its process handle`);
    return null;
  }
  /**
   * Ends the tracked descendants that are still the very processes first seen (same id and start time). Each one is ended through a handle
   * whose start time is checked against the one first seen, and the list is read again before the next, so an id that another program
   * took is never signalled by this path. Returns what still ran at the deadline, or null when the process list could not be read.
   */
  async endMembers(tree: DevTree, until: number): Promise<number[] | null> {
    const ended = new Set<number>();
    // A command that reaches the budget is ended with it (its own timeout), never left running; no read starts once the budget is spent.
    const read = () => Date.now() >= until ? Promise.resolve(null) : this.within(this.snapshot(this.budget(until)), until);
    let last: number[] | null = null;
    const failed = new Set<number>();
    for (;;) {
      const rows = await read();
      // Out of budget: what the last list showed still running is the answer; with no list at all the tree is unconfirmed.
      if (!rows) return Date.now() >= until ? last : null;
      // Descendants that appeared since the last look are owned too, so a child forked late is ended and waited for like the earlier ones.
      const seen = findDescendants(rows, tree.child.pid!, this.rootBinding(tree, this.handleHeld(tree)), tree.members, tree.since);
      for (const [pid, created] of seen.members) tree.members.set(pid, created);
      if (seen.gaps) tree.unknown = true;
      const live = [...tree.members].filter(([pid, created]) => rows.some(r => r.pid === pid && r.created === created)).map(([pid]) => pid).filter(p => p !== process.pid);
      // A member whose end failed stays a survivor even when a later list no longer shows it.
      const open = [...new Set([...live, ...failed])];
      if (!live.length) return open;
      last = open;
      if (Date.now() >= until) return open;
      const next = live.find(p => !ended.has(p));
      if (next === undefined) { await sleep(100); continue; }
      ended.add(next);
      // Through a handle checked against the start time first seen: a member whose id another program took is never ended, and one that does not answer stays a survivor.
      const outcome = await this.within(this.endProcess(next, tree.members.get(next)!, this.budget(until)), until).catch(() => null);
      if (outcome !== 'ended' && outcome !== 'gone' && outcome !== 'mismatch') failed.add(next);
    }
  }
  budget(until: number): number { return Math.max(1, until - Date.now()); }
  /** Every command here carries the remaining budget as its own timeout, so it ends by the deadline and its end is what this waits for; the grace only backs up a command that never reports. */
  commandGraceMs = 1_000;
  readonly abandoned: Array<Promise<unknown>> = [];
  async within<T>(work: Promise<T>, until: number): Promise<T | null> {
    const result = await Promise.race([work.then(value => ({ value })), sleep(Math.max(0, until - Date.now()) + this.commandGraceMs).then(() => null)]);
    if (result) return result.value;
    this.abandoned.push(work.catch(() => {}));
    return null;
  }
  /** While this runner holds the root's child handle its id cannot belong to another program; once the handle is gone, only a start time taken while it was held names the root. */
  handleHeld(tree: DevTree): boolean { return tree.child.exitCode === null && tree.child.signalCode === null; }
  rootBinding(tree: DevTree, held: boolean): bigint | null { return tree.root ?? (held ? null : UNBOUND_ROOT); }
  /** The Dev server's processes seen from the launch on, by root: what Stop must still end after the root itself is gone. */
  readonly devTrees = new Map<number, DevTree>();
  track(child: ChildProcess): void {
    const root = child.pid;
    if (!root || this.devTrees.has(root)) return;
    const since = fileTimeOf(this.clock() - 2_000);
    const tree: DevTree = { child, since, root: null, members: new Map(), unknown: false, inflight: null, next: null, look: async () => {} };
    const once = async () => {
      const heldBefore = this.handleHeld(tree);
      // The last look of a retirement runs inside its budget like every other command.
      // Every look carries a timeout no longer than the retirement's, so one still running when Stop comes ends within that bound.
      const rows = await this.snapshot(tree.deadline === undefined ? Math.min(15_000, this.confirmMs) : this.budget(tree.deadline));
      if (!rows) { tree.unknown = true; return; }
      const seen = findDescendants(rows, root, this.rootBinding(tree, heldBefore && this.handleHeld(tree)), tree.members, since);
      tree.root ??= seen.root;
      if (seen.gaps) tree.unknown = true;
      for (const [pid, created] of seen.members) tree.members.set(pid, created);
      // A successful read never clears a failed one: it cannot show a process that came and went between the two.
    };
    const start = () => {
      // No look starts after the retirement's budget closed.
      if (tree.deadline !== undefined && Date.now() > tree.deadline) return Promise.resolve();
      const p: Promise<void> = once().finally(() => { if (tree.inflight === p) tree.inflight = null; }); tree.inflight = p; return p;
    };
    // Looks are coalesced: at most one runs and one waits, so a slow process list never builds a backlog. A fresh look starts after the one running.
    tree.look = (fresh = false) => {
      if (!tree.inflight) return start();
      if (!fresh) return tree.inflight;
      return tree.next ??= tree.inflight.then(() => { tree.next = null; return start(); });
    };
    this.devTrees.set(root, tree);
    void tree.look();
    tree.timer = setInterval(() => { void tree.look(); }, 1_000);
    tree.timer.unref();
    // The root leaving on its own leaves whatever it started: end those now, and keep the outcome for the next Stop.
    child.once('exit', () => {
      if (this.devTrees.get(root) !== tree || tree.ending) return;
      this.retire(root, true);
    });
  }
  /** Dev server kills started by `stopDev`; Stop answers only once each has ended, and fails if a process survived. */
  readonly devKills = new Set<Promise<void>>();
  /** What those kills could not confirm ended, kept after a kill finished until a Stop reported it. */
  readonly devFailures: string[] = [];
}
