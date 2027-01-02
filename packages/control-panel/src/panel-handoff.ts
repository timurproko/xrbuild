import { fork, type ChildProcess, type ForkOptions } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { log } from './env.ts';
import { createPanelFront } from './panel-front.ts';
import type { ServerOptions } from './server.ts';

type Message = { type: string; port?: number; message?: string; instanceId?: string; code?: 'rebuild-required'; update?: boolean };

/** How long a worker that must exit before a recovery may take to release its services before it is killed. */
const RETIRE_ALLOWANCE_MS = 10_000;
/** A worker failing again this soon after a recovery started it closes the panel rather than starting another. */
const RECOVERY_WINDOW_MS = 60_000;

function request(child: ChildProcess, command: object, accepted: string[], timeoutMs = 30_000): Promise<Message> {
  return new Promise((resolve, reject) => {
    const timer = timeoutMs ? setTimeout(() => finish(new Error('The panel worker did not respond')), timeoutMs) : undefined;
    const finish = (error?: Error, message?: Message) => {
      clearTimeout(timer);
      child.off('message', onMessage); child.off('exit', onExit); child.off('error', onError);
      if (error) reject(error); else resolve(message!);
    };
    const onMessage = (value: unknown) => {
      const message = value as Message;
      if (message.type === 'failed') finish(Object.assign(new Error(message.message || 'Panel preparation failed'), { code: message.code }));
      else if (accepted.includes(message.type)) finish(undefined, message);
    };
    const onExit = (code: number | null) => finish(new Error(`Panel worker exited before responding (${code})`));
    const onError = (error: Error) => finish(error);
    child.on('message', onMessage); child.once('exit', onExit); child.once('error', onError);
    child.send(command, error => { if (error) finish(error); });
  });
}

export function createHandoffSupervisor(options: ServerOptions & { port: number }, frontFiles = ['panel-front-lifecycle.ts', 'panel-handoff.ts', 'panel-front.ts', 'panel-worker.ts'].map(name => fileURLToPath(new URL(name, import.meta.url))), coldRestartAction: () => Promise<void> = async () => {}) {
  async function frontRevision() {
    const hash = createHash('sha256');
    for (const file of frontFiles) {
      hash.update(file).update('\0');
      try { hash.update(await readFile(file)); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        hash.update('\0missing');
      }
      hash.update('\0');
    }
    return hash.digest('hex');
  }
  let loadedFrontRevision = '';
  const front = createPanelFront(options.port), events = new EventEmitter();
  const children = new Set<ChildProcess>();
  const stopping = new Map<ChildProcess, Promise<void>>();
  let active: ChildProcess | null = null, activePort = 0, started = false, closing = false;
  let switching: Promise<void> | null = null, closingWork: Promise<void> | null = null, recovering: Promise<void> | null = null;
  let recoveredAt = -Infinity;

  function spawnWorker() {
    // Node forwards this spawn option, although its ForkOptions type omits it.
    const workerOptions: ForkOptions & { windowsHide: boolean } = {
      stdio: ['ignore', 'inherit', 'pipe', 'ipc'], env: process.env, windowsHide: true,
    };
    const child = fork(fileURLToPath(new URL('./panel-worker.ts', import.meta.url)), [], workerOptions);
    children.add(child);
    // A launcher may discard the front's own output, so what the worker prints when Node or native code fails, which no
    // panel code can log, goes into the panel log.
    createInterface({ input: child.stderr!, crlfDelay: Infinity }).on('line', line => { if (line.trim()) log(`[panel worker] ${line}`); });
    child.once('exit', (code, signal) => {
      children.delete(child);
      if (child === active && !closing) recover(`The panel worker exited unexpectedly (${code ?? signal})`);
    });
    child.on('message', value => {
      const message = value as Message;
      if (child !== active || closing) return;
      if (message.type === 'restart') void restart(message.update === true);
      if (message.type === 'quit') void close();
    });
    return child;
  }
  function stopWorker(child: ChildProcess): Promise<void> {
    const existing = stopping.get(child);
    if (existing) return existing;
    if (child.exitCode !== null || child.signalCode !== null)
      return child.exitCode === 0 ? Promise.resolve() : Promise.reject(new Error('Panel worker exited without releasing its services'));
    const work = new Promise<void>((resolve, reject) => {
      let failure = '';
      const onMessage = (value: unknown) => { const message = value as Message; if (message.type === 'failed' && message.message) failure = message.message; };
      child.on('message', onMessage);
      child.once('exit', code => {
        child.off('message', onMessage);
        if (code === 0) resolve(); else reject(new Error(`Panel worker did not release its services${failure ? `: ${failure}` : ''}`));
      });
      child.send({ type: 'shutdown' }, error => { if (error) reject(error); });
    });
    stopping.set(child, work);
    return work;
  }
  async function prepare(child: ChildProcess, recoverInitial = false) { await request(child, { type: 'prepare', options: { ...options, frontPid: process.pid }, recoverInitial }, ['prepared'], 0); }
  async function activate(child: ChildProcess): Promise<number> {
    const result = await request(child, { type: 'activate' }, ['active'], 0);
    if (!Number.isInteger(result.port) || !result.port) throw new Error('The replacement panel did not report its port');
    return result.port;
  }
  async function start() {
    if (started) throw new Error('Panel front is already started');
    started = true;
    loadedFrontRevision = await frontRevision();
    const child = spawnWorker();
    try {
      await prepare(child, true);
      activePort = await activate(child);
      active = child;
      front.select(activePort);
      await front.listen();
    } catch (error) {
      await close();
      throw error;
    }
  }
  function restart(update = false) {
    return switching ??= (async () => {
      const old = active;
      if (!old || closing) return;
      let replacement: ChildProcess | null = null, locked = false;
      try {
        let cold = await frontRevision() !== loadedFrontRevision;
        if (!cold) { replacement = spawnWorker(); await prepare(replacement); }
        while (!closing) {
          if (!cold && await frontRevision() !== loadedFrontRevision) {
            cold = true;
            if (replacement) { await stopWorker(replacement); replacement = null; }
          }
          const idle = await request(old, { type: 'transfer-check' }, ['transfer-idle', 'transfer-busy']);
          if (idle.type === 'transfer-busy') { await new Promise(resolve => setTimeout(resolve, 250)); continue; }
          front.select(null);
          if (update && !cold) front.holdHostReads();
          const drained = await front.drain(250);
          // A recovery from the old worker ending holds requests for the fresh worker; they must not go to its port.
          if (closing || active !== old) return;
          if (!drained) { front.select(activePort); await new Promise(resolve => setTimeout(resolve, 250)); continue; }
          const result = await request(old, { type: 'transfer' }, ['transfer-ready', 'transfer-busy']);
          if (result.type === 'transfer-ready') { locked = true; break; }
          if (active !== old) return;
          front.select(activePort);
          await new Promise(resolve => setTimeout(resolve, 250));
        }
        if (closing) return;
        active = null;
        await stopWorker(old);
        if (cold || await frontRevision() !== loadedFrontRevision) {
          if (replacement) { await stopWorker(replacement); replacement = null; }
          await close(true);
          return;
        }
        if (!replacement) throw new Error('The replacement panel was not prepared');
        const port = await activate(replacement);
        active = replacement; replacement = null;
        activePort = port;
        front.select(port);
        events.emit('switched');
      } catch (error) {
        const message = (error as Error).message;
        // The old worker ending before the transfer locked is already being recovered from.
        if (closing || recovering) return;
        if (!locked) {
          front.select(activePort);
          const code = (error as { code?: string }).code;
          if (old.connected) old.send({ type: 'preparation-failed', message, ...(code === 'rebuild-required' ? { code } : {}) });
          events.emit('preparation-failed', message);
        } else recover(message);
      } finally {
        if (replacement) await stopWorker(replacement).catch(() => {});
      }
    })().finally(() => { switching = null; });
  }
  /** Stops a worker that has not exited yet, and kills it when it does not exit on its own within the allowance. */
  async function retire(child: ChildProcess) {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    const allowance = new Promise(resolve => setTimeout(resolve, RETIRE_ALLOWANCE_MS).unref());
    await Promise.race([stopWorker(child).catch(() => {}), allowance]);
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  }
  /**
   * Keeps the public port when the active worker ends or a switch fails after the transfer locked: requests wait while a
   * fresh worker starts as a launch would, discovering and opening every service itself.
   */
  function recover(reason: string) {
    if (closing || recovering) return;
    active = null;
    if (Date.now() - recoveredAt < RECOVERY_WINDOW_MS) {
      events.emit('fatal', reason);
      void close();
      return;
    }
    front.select(null);
    events.emit('recovering', reason);
    recovering = (async () => {
      try {
        // A prepared replacement skipped the services the old worker held, and a worker still running may hold them: the
        // fresh worker starts only once every earlier one has exited. Windows ends a worker's own child processes with it.
        await Promise.all([...children].map(retire));
        if (closing) return;
        const child = spawnWorker();
        await prepare(child, true);
        const port = await activate(child);
        if (closing) return;
        active = child; activePort = port; recoveredAt = Date.now();
        front.select(port);
        events.emit('recovered', reason);
      } catch (error) {
        if (closing) return;
        events.emit('fatal', `${reason}. The panel could not start again: ${(error as Error).message}`);
        void close();
      }
    })().finally(() => { recovering = null; });
  }
  function close(coldRestart = false) {
    return closingWork ??= (async () => {
      closing = true;
      if (started) await front.close({ restarting: coldRestart });
      await Promise.all([...children].map(child => stopWorker(child).catch(() => {})));
      if (coldRestart) {
        try { await coldRestartAction(); events.emit('cold-restart'); }
        catch (error) { events.emit('fatal', (error as Error).message); }
      }
      events.emit('closed');
    })();
  }
  return { events, start, restart, close };
}
