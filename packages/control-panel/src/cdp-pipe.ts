// A Chrome DevTools Protocol connection over the pipe a browser opens with --remote-debugging-pipe: the panel's own
// two inherited handles, with no listening port for another program to reach. Messages are JSON ending in a NUL byte.
import type { Readable, Writable } from 'node:stream';

export interface CdpEvent { method: string; sessionId?: string; params?: Record<string, unknown> }

export class CdpPipe {
  private next = 1;
  private buffer = '';
  private readonly pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }>();
  private closed = false;
  private readonly listeners = new Set<(event: CdpEvent) => void>();

  onEvent(listener: (event: CdpEvent) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private readonly toBrowser: Writable;
  constructor(toBrowser: Writable, fromBrowser: Readable) {
    this.toBrowser = toBrowser;
    fromBrowser.setEncoding('utf8');
    fromBrowser.on('data', (chunk: string) => this.read(chunk));
    const end = () => this.close(new Error('The browser closed its debugging pipe'));
    fromBrowser.on('close', end); fromBrowser.on('error', end);
    toBrowser.on('error', end);
  }

  private read(chunk: string): void {
    this.buffer += chunk;
    for (let end = this.buffer.indexOf('\0'); end >= 0; end = this.buffer.indexOf('\0')) {
      const text = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 1);
      let message: { id?: number; result?: unknown; error?: { message?: string }; method?: string; sessionId?: string; params?: Record<string, unknown> };
      try { message = JSON.parse(text); } catch { continue; }
      const waiting = typeof message.id === 'number' ? this.pending.get(message.id) : undefined;
      if (!waiting) {
        if (typeof message.method === 'string') for (const listener of this.listeners) listener(message as CdpEvent);
        continue;
      }
      this.pending.delete(message.id!);
      clearTimeout(waiting.timer);
      if (message.error) waiting.reject(new Error(message.error.message ?? 'The browser refused the request'));
      else waiting.resolve(message.result);
    }
  }

  private close(error: Error): void {
    if (this.closed) return;
    this.closed = true;
    for (const listener of this.listeners) listener({ method: 'Browser.pipeClosed' });
    for (const [id, waiting] of this.pending) { clearTimeout(waiting.timer); waiting.reject(error); this.pending.delete(id); }
  }

  send<T = unknown>(method: string, params: object = {}, sessionId?: string, timeoutMs = 10_000): Promise<T> {
    if (this.closed) return Promise.reject(new Error('The browser closed its debugging pipe'));
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`The browser did not answer ${method}`)); }, timeoutMs);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      this.toBrowser.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0', error => {
        if (!error) return;
        this.pending.delete(id); clearTimeout(timer); reject(error);
      });
    });
  }

  /** The first open page's picture as PNG bytes: the whole page as drawn, its HTML on top of the canvas included. */
  async capturePage(): Promise<Buffer> {
    const { targetInfos } = await this.send<{ targetInfos: { targetId: string; type: string; url: string }[] }>('Target.getTargets');
    const page = targetInfos.find(target => target.type === 'page' && !target.url.startsWith('about:') && !target.url.startsWith('devtools:'));
    if (!page) throw new Error('The browser has no app page open');
    const { sessionId } = await this.send<{ sessionId: string }>('Target.attachToTarget', { targetId: page.targetId, flatten: true });
    try {
      const { data } = await this.send<{ data: string }>('Page.captureScreenshot', { format: 'png', fromSurface: true }, sessionId);
      return Buffer.from(data, 'base64');
    } finally {
      void this.send('Target.detachFromTarget', { sessionId }).catch(() => {});
    }
  }
}
