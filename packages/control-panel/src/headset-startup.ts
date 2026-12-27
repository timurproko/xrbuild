import { randomUUID } from 'node:crypto';
import { HeadsetError } from './headset-adb.ts';

const MAX_STARTUP_MS = 30_000;
const LEASE_MS = 5_000;
const FIRST_WAKE_MS = 3_000;
const documentId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
export type ManualHeadsetStatus = 'opening' | 'wear' | 'enter' | 'session' | 'running';
export interface HeadsetReport { token?: unknown; stage?: unknown; document?: unknown; previous?: unknown }
export const HEADSET_ENDED = 'This run has ended. Start it again in XR Build.';

/** An Android VIEW intent opens a tab but does not own it. The lease owns only one SDK document at a time. */
export class ManualHeadsetStartup {
  readonly token = randomUUID();
  readonly address: URL;
  private owner: { id: string; until: number; left: boolean } | null = null;
  private stopped = false;
  private phase: ManualHeadsetStatus = 'opening';
  private deadline?: ReturnType<typeof setTimeout>;
  private wake?: ReturnType<typeof setTimeout>;
  private drain?: () => void;

  private readonly status: (stage: ManualHeadsetStatus) => void;
  private readonly fail: (message: string) => void;
  private readonly timeout: number;

  constructor(address: string, status: (stage: ManualHeadsetStatus) => void, fail: (message: string) => void, timeout = MAX_STARTUP_MS) {
    this.status = status;
    this.fail = fail;
    this.timeout = timeout;
    this.address = new URL(address);
    this.address.searchParams.set('app-immersive-run', this.token);
    this.address.searchParams.set('app-headset-entry', 'manual');
    this.publish();
  }

  private publish(): void {
    clearTimeout(this.wake);
    if (this.stopped) return;
    this.status(this.phase);
    if (this.phase === 'opening' || this.phase === 'enter' || this.phase === 'running') {
      this.wake = setTimeout(() => this.status('wear'), this.owner ? LEASE_MS : FIRST_WAKE_MS);
      this.wake.unref();
    }
  }

  private arm(message: string): void {
    clearTimeout(this.deadline);
    this.deadline = setTimeout(() => this.fail(message), this.timeout);
    this.deadline.unref();
  }

  matches(address: URL): boolean {
    const keys = ['app-immersive-run', 'app-headset-entry', 'app-preview-token', 'app-preview-session', 'app-preview-route', 'app-project'];
    return !this.stopped && address.origin === this.address.origin && address.pathname === this.address.pathname
      && keys.every(key => address.searchParams.get(key) === this.address.searchParams.get(key));
  }

  receive(origin: string, input: HeadsetReport | null): number {
    if (origin !== this.address.origin || input?.token !== this.token) return 404;
    const id = input.document, owner = this.owner;
    if (input.stage === 'left' && owner && id === owner.id) {
      if (owner.left) return 204;
      owner.left = true;
      owner.until = 0;
      this.drain?.();
      if (!this.stopped) {
        this.phase = 'opening';
        this.arm('The headset app did not reload with a compatible runtime.');
        this.publish();
      }
      return 204;
    }
    if (this.stopped) return 404;
    if (input.stage === 'boot') {
      if (this.phase === 'opening' && !this.deadline) this.arm('The headset app did not load with a compatible runtime. For a built preview, rebuild it with the current app runtime.');
      return 204;
    }
    if (!documentId(id)) return 404;
    const now = Date.now();
    if (input.stage === 'loaded') {
      if (owner?.id === id && owner.left) return 404;
      if (owner && owner.id !== id) {
        if (input.previous !== owner.id) return 404;
        // A successor knows the last granted ID from the same tab. Do not overlap leases if pagehide is still in flight.
        if (!owner.left && now < owner.until) return 409;
      }
      if (!owner || owner.id !== id) {
        this.owner = { id, until: now + LEASE_MS, left: false };
        clearTimeout(this.deadline); this.deadline = undefined;
        this.phase = 'enter';
      } else owner.until = now + LEASE_MS;
      this.publish();
      return 204;
    }
    if (!owner || owner.id !== id || owner.left) return 404;
    if (input.stage === 'lease') {
      owner.until = now + LEASE_MS;
      this.publish();
      return 204;
    }
    if (now >= owner.until) return 404;
    switch (input.stage) {
      case 'session':
        if (this.phase === 'session') return 204;
        if (this.phase !== 'enter') return 404;
        this.phase = 'session';
        this.arm('The headset entered XR but the app did not draw a frame. Check that the app uses the runtime animation loop.');
        break;
      case 'frame':
        if (this.phase === 'running') return 204;
        if (this.phase !== 'session') return 404;
        clearTimeout(this.deadline); this.deadline = undefined;
        this.phase = 'running';
        break;
      case 'exited':
        if (this.phase === 'enter') return 204;
        if (this.phase !== 'session' && this.phase !== 'running') return 404;
        clearTimeout(this.deadline); this.deadline = undefined;
        this.phase = 'enter';
        break;
      case 'unsupported': case 'renderer': case 'rejected':
        this.fail(input.stage === 'unsupported' ? 'This app has no supported immersive WebXR session on the headset'
          : input.stage === 'renderer' ? 'The app could not initialize its immersive renderer'
            : 'The headset browser refused to start the WebXR session');
        return 204;
      default: return 404;
    }
    this.publish();
    return 204;
  }

  revoke(): void {
    this.stopped = true;
    clearTimeout(this.deadline);
    clearTimeout(this.wake);
  }

  /** Give a responsive document its next poll to end XR before taking away the tunnel. Never wait beyond its lease. */
  async drained(): Promise<void> {
    const remaining = (this.owner?.until ?? 0) - Date.now();
    if (remaining <= 0) return;
    await new Promise<void>(resolve => {
      const timer = setTimeout(() => { this.drain = undefined; resolve(); }, remaining);
      this.drain = () => { clearTimeout(timer); this.drain = undefined; resolve(); };
    });
  }
}

export function headsetPreviewHead(dev: boolean): string {
  const cover = '<script>{const q=new URLSearchParams(location.search);if(q.has("app-immersive-run")&&q.get("app-headset-entry")!=="manual")document.documentElement.style.visibility="hidden"}</script>';
  // Vite dispatches this before navigating away, while the app can still send its run-bound reload report.
  const boot = `<script>(()=>{const q=new URLSearchParams(location.search),token=q.get('app-immersive-run');if(top!==window||q.get('app-headset-entry')!=='manual'||!token)return;try{const p=new URL(q.get('app-preview-panel'));if(p.protocol!=='http:'||p.hostname!=='127.0.0.1'||!p.port||p.username||p.password)return;fetch(new URL('/api/headset/frame',p),{method:'POST',credentials:'omit',referrerPolicy:'origin',body:JSON.stringify({token,stage:'boot'})}).catch(()=>{});}catch{}})()</script>`;
  return boot + cover + (dev ? '<script type="module">import.meta.hot?.on("vite:beforeFullReload",()=>document.dispatchEvent(new Event("app-preview-full-reload")))</script>' : '');
}

export class HeadsetStartup {
  readonly token = randomUUID();
  readonly address: URL;
  readonly ready: Promise<void>;
  private complete!: () => void;
  private reject!: (error: Error) => void;
  private phase: 'opening' | 'loaded' | 'session' | 'ready' | 'failed' = 'opening';
  private reloading = false;
  private timer: ReturnType<typeof setTimeout>;
  private readonly reload: () => void;
  private readonly note: (line: string) => void;

  constructor(address: string, reload: () => void, note: (line: string) => void, timeout = MAX_STARTUP_MS) {
    this.reload = reload;
    this.note = note;
    this.address = new URL(address);
    this.address.searchParams.set('app-immersive-run', this.token);
    this.ready = new Promise((resolve, reject) => { this.complete = resolve; this.reject = reject; });
    this.timer = setTimeout(() => this.fail(this.phase === 'opening'
      ? 'The headset app did not load with a compatible runtime. For a built preview, rebuild it with the current app runtime.'
      : this.phase === 'session' ? 'The headset entered XR but the app did not draw a frame. Check that the app uses the runtime animation loop.'
        : 'The headset app loaded but did not enter XR. Finish the runtime’s one-time headset setup if it is still open.'), timeout);
  }

  receive(origin: string, input: { token?: unknown; stage?: unknown }): boolean {
    if (origin !== this.address.origin || input?.token !== this.token || this.phase === 'failed') return false;
    switch (input.stage) {
      case 'loaded':
        if (this.phase !== 'opening') return false;
        this.phase = 'loaded'; return true;
      case 'session':
        if (this.phase !== 'loaded') return false;
        this.phase = 'session'; return true;
      case 'frame':
        if (this.phase !== 'session') return false;
        clearTimeout(this.timer);
        this.phase = 'ready'; this.complete(); return true;
      case 'reload':
        if (this.phase !== 'ready' || this.reloading) return false;
        this.reloading = true;
        this.reload(); return true;
      case 'unsupported': case 'rejected': case 'renderer':
        if (this.phase !== 'loaded' && this.phase !== 'session') return false;
        this.fail(input.stage === 'unsupported' ? 'This app has no supported immersive WebXR session on the headset'
          : input.stage === 'renderer' ? 'The app could not initialize its immersive renderer'
            : 'The immersive runtime refused to start the WebXR session');
        return true;
      default: return false;
    }
  }

  fail(message: string): void {
    if (this.phase === 'ready' || this.phase === 'failed') return;
    clearTimeout(this.timer);
    this.phase = 'failed';
    this.note(message);
    this.reject(new HeadsetError(message));
  }
}
