import { fork, type ChildProcess, type ForkOptions } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { log } from './env.ts';
import { createPanelFront } from './panel-front.ts';
import type { ServerOptions } from './server.ts';

type Message = { type: string; port?: number; message?: string; instanceId?: string };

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
      if (message.type === 'failed') finish(new Error(message.message || 'Panel preparation failed'));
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
  let switching: Promise<void> | null = null, closingWork: Promise<void> | null = null;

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
      if (child === active && !closing) {
        active = null;
        events.emit('fatal', `The panel worker exited unexpectedly (${code ?? signal})`);
        void close();
      }
    });
    child.on('message', value => {
      const message = value as Message;
      if (child !== active || closing) return;
      if (message.type === 'restart') void restart();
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
      child.once('exit', code => code === 0 ? resolve() : reject(new Error('Panel worker did not release its services')));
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
  function restart() {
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
          const drained = await front.drain(250);
          if (closing) return;
          if (!drained) { front.select(activePort); await new Promise(resolve => setTimeout(resolve, 250)); continue; }
          const result = await request(old, { type: 'transfer' }, ['transfer-ready', 'transfer-busy']);
          if (result.type === 'transfer-ready') { locked = true; break; }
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
        if (!locked && !closing) {
          front.select(activePort);
          if (old.connected) old.send({ type: 'preparation-failed', message });
          events.emit('preparation-failed', message);
        } else if (!closing) {
          events.emit('fatal', message);
          void close();
        }
      } finally {
        if (replacement) await stopWorker(replacement).catch(() => {});
      }
    })().finally(() => { switching = null; });
  }
  function close(coldRestart = false) {
    return closingWork ??= (async () => {
      closing = true;
      if (started) await front.close();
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
