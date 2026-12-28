// A WebDriver BiDi session with a Firefox preview: Firefox's way in for Screenshots, where Chromium has its debugging pipe
// (cdp-pipe.ts). Firefox has no pipe. Started with `--remote-debugging-port 0`, it listens on a free 127.0.0.1 port and
// writes that port to WebDriverBiDiServer.json in its profile. Firefox allows one session at a time, so the panel opens it
// as soon as the browser is up and keeps it until the browser ends: no other program can then drive the preview.
import fs from 'node:fs/promises';
import path from 'node:path';

export const BIDI_SERVER_FILE = 'WebDriverBiDiServer.json';
export const BIDI_OPEN_TIMEOUT_MS = 15_000;
const LOOPBACK = new Set(['127.0.0.1', 'localhost']);

type Pending = { resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> };

export class BidiSession {
  private next = 1;
  private readonly pending = new Map<number, Pending>();
  private ended: Error | null = null;
  private readonly socket: WebSocket;
  constructor(socket: WebSocket) {
    this.socket = socket;
    socket.onmessage = event => this.read(String(event.data));
    socket.onclose = () => this.end(new Error('Firefox closed its screenshot connection'));
    socket.onerror = () => this.end(new Error('Firefox closed its screenshot connection'));
  }

  private read(text: string): void {
    let message: { id?: unknown; type?: unknown; result?: unknown; message?: unknown };
    try { message = JSON.parse(text); } catch { return; }
    const waiting = typeof message.id === 'number' ? this.pending.get(message.id) : undefined;
    if (!waiting) return;
    this.pending.delete(message.id as number);
    clearTimeout(waiting.timer);
    if (message.type === 'error') waiting.reject(new Error(typeof message.message === 'string' && message.message ? message.message : 'Firefox refused the request'));
    else waiting.resolve(message.result);
  }

  private end(error: Error): void {
    this.ended ??= error;
    for (const [id, waiting] of this.pending) { clearTimeout(waiting.timer); waiting.reject(this.ended); this.pending.delete(id); }
  }

  send<T = unknown>(method: string, params: object = {}, timeoutMs = 10_000): Promise<T> {
    if (this.ended) return Promise.reject(this.ended);
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Firefox did not answer ${method}`)); }, timeoutMs);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      try { this.socket.send(JSON.stringify({ id, method, params })); } catch (error) { this.pending.delete(id); clearTimeout(timer); reject(error as Error); }
    });
  }

  /** The app page's picture as PNG bytes: the viewport as drawn, its HTML on top of the canvas included. */
  async capturePage(): Promise<Buffer> {
    const { contexts } = await this.send<{ contexts: { context: string; url: string }[] }>('browsingContext.getTree', { maxDepth: 0 });
    const page = contexts.find(context => /^https?:/.test(context.url));
    if (!page) throw new Error('The browser has no app page open');
    const { data } = await this.send<{ data: string }>('browsingContext.captureScreenshot', { context: page.context });
    return Buffer.from(data, 'base64');
  }

  close(): void {
    this.end(new Error('Firefox closed its screenshot connection'));
    try { this.socket.close(); } catch { /* already closed: the session ends with the socket either way */ }
  }
}

export interface FirefoxSessionOptions {
  /** True once the browser has exited, so the wait for its port ends at once. */
  ended(): boolean;
  timeoutMs?: number;
  pollMs?: number;
  Socket?: typeof WebSocket;
}

/** Waits for the Firefox using `profile` to listen, then opens and holds its one WebDriver BiDi session. */
export async function openFirefoxSession(profile: string, { ended, timeoutMs = BIDI_OPEN_TIMEOUT_MS, pollMs = 100, Socket = WebSocket }: FirefoxSessionOptions): Promise<BidiSession> {
  const deadline = Date.now() + timeoutMs;
  const failed = (reason: string) => new Error(`Firefox did not open its screenshot connection: ${reason}. Stop the preview and start it again.`);
  // Null until Firefox listens, and while the file is only half written.
  const listening = async () => {
    try { return JSON.parse(await fs.readFile(path.join(profile, BIDI_SERVER_FILE), 'utf8')) as { ws_host?: unknown; ws_port?: unknown }; } catch { return null; }
  };
  let found = await listening();
  while (!found) {
    if (ended()) throw failed('the browser closed first');
    if (Date.now() >= deadline) throw failed(`it was not listening after ${Math.round(timeoutMs / 1000)} seconds`);
    // Unreferenced so a pending wait never keeps the panel's process alive.
    await new Promise(resolve => setTimeout(resolve, pollMs).unref());
    found = await listening();
  }
  const port = Number(found.ws_port), host = String(found.ws_host);
  if (!LOOPBACK.has(host) || !Number.isInteger(port) || port < 1 || port > 65535) throw failed('it named a port that is not on this computer');
  const socket = new Socket(`ws://${host}:${port}/session`);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(failed('it did not accept the connection')); }, Math.max(1000, deadline - Date.now()));
    socket.onopen = () => { clearTimeout(timer); resolve(); };
    socket.onerror = () => { clearTimeout(timer); reject(failed('it did not accept the connection')); };
  });
  const session = new BidiSession(socket);
  try {
    await session.send('session.new', { capabilities: {} });
  } catch (error) {
    session.close();
    throw failed(/Maximum number of active sessions/.test((error as Error).message) ? 'another program already holds its remote session' : (error as Error).message);
  }
  return session;
}
