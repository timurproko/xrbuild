import type { HostInfo, NativeMeshReply } from './host.ts';
import type { SocketLike } from './channel.ts';

/** Document-scoped replacement for the socket only; HostChannel keeps its wire decoder. */
export class NativeChannel implements SocketLike {
  binaryType = 'arraybuffer';
  readyState = 0;
  onopen: SocketLike['onopen'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;
  onmessage: SocketLike['onmessage'] = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private deadline: ReturnType<typeof setTimeout> | null = null;
  private queue = new Map<string, ArrayBuffer>();
  private host: HostInfo;
  constructor(host: HostInfo) { this.host = host; this.timer = setTimeout(() => this.poll(), 0); }
  send(data: ArrayBuffer): void {
    if (this.readyState !== 1 || data.byteLength < 16 || data.byteLength > 16400) return;
    const bytes = new Uint8Array(data); let key = String(bytes[0]);
    if (bytes[0] === 106) {
      try { const j = JSON.parse(new TextDecoder().decode(bytes.subarray(16))); key += ':' + j.op + ':' + (j.topic ?? 'watch'); } catch { return; }
    }
    if (!this.queue.has(key) && this.queue.size >= 136) return;
    this.queue.set(key, data.slice(0));
  }
  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3; if (this.timer) clearTimeout(this.timer); if (this.deadline) clearTimeout(this.deadline);
    this.queue.clear(); this.onclose?.();
  }
  private poll(): void {
    if (this.readyState === 3) return;
    try {
      if (!this.host.meshActive?.()) throw new Error('Page channel retired');
      const frames: string[] = []; let size = 0;
      for (const [key, frame] of this.queue) {
        const encoded = btoa(String.fromCharCode(...new Uint8Array(frame)));
        if (frames.length >= 8 || size + encoded.length > 30000) break;
        frames.push(encoded); size += encoded.length; this.queue.delete(key);
      }
      this.deadline = setTimeout(() => { this.onerror?.(); this.close(); }, 2000);
      this.host.channelRequest!('/channel', JSON.stringify({ epoch: 'channel', frames }), value => this.receive(value));
    } catch { this.onerror?.(); this.close(); }
  }
  private receive(value: NativeMeshReply): void {
    if (this.readyState === 3) return;
    if (this.deadline) clearTimeout(this.deadline);
    try {
      if (!this.host.meshActive?.() || value.status !== 200 || !(value.body instanceof ArrayBuffer) || value.body.byteLength < 4 || value.body.byteLength > 16 * 1024 * 1024) throw new Error('Invalid page channel batch');
      const view = new DataView(value.body); const count = view.getUint32(0, true); let at = 4;
      if (count > 128) throw new Error('Oversized page channel batch');
      const frames: ArrayBuffer[] = [];
      for (let i = 0; i < count; ++i) {
        if (at + 4 > view.byteLength) throw new Error('Truncated page channel batch');
        const length = view.getUint32(at, true); at += 4;
        if (length < 16 || at + length > view.byteLength) throw new Error('Invalid page channel frame');
        frames.push(value.body.slice(at, at + length)); at += length;
      }
      if (at !== view.byteLength) throw new Error('Unexpected page channel bytes');
      if (this.readyState === 0) { this.readyState = 1; this.onopen?.(); }
      for (const data of frames) this.onmessage?.({ data });
      this.timer = setTimeout(() => this.poll(), 16);
    } catch { this.onerror?.(); this.close(); }
  }
}
