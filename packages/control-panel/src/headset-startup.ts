import { randomUUID } from 'node:crypto';

const MAX_STARTUP_MS = 30_000;
const LEASE_MS = 5_000;
const NO_FRAME = 'The headset entered XR but the app did not draw a frame. Check that the app uses the runtime animation loop.';
const PAGE_NOT_READY = 'The headset browser started loading the app, but the app did not finish starting.';
const documentId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
type HeadsetStage = 'opening' | 'enter' | 'session' | 'immersive';
/** `mrFallback`: the saved Mode is MR, the browser has no mixed reality, and the page runs in VR. Per run, never saved. */
export interface HeadsetReadiness { stage: HeadsetStage; pageLoaded: boolean; frameReady: boolean; automatic?: boolean; frameDocument?: string; mrFallback?: boolean; inputs?: HeadsetInputsSeen }
/** What the page's session reports of its input sources: hands drawn, active controllers, controllers only tracked. Per run, never saved. */
export interface HeadsetInputsSeen { hands: number; controllers: number; tracked: number }
export interface HeadsetReport { token?: unknown; stage?: unknown; document?: unknown; previous?: unknown }

/** An Android VIEW intent opens a tab but does not own it. The lease owns only one SDK document at a time. */
export class ManualHeadsetStartup {
  readonly token = randomUUID();
  readonly address: URL;
  private owner: { id: string; receipt: string; until: number; left: boolean } | null = null;
  private stopped = false;
  private phase: HeadsetStage = 'opening';
  private pageLoaded = false;
  private pageStarted = false;
  private mrFallback = false;
  private inputs: HeadsetInputsSeen | null = null;
  private deadline?: ReturnType<typeof setTimeout>;
  private leaseTimer?: ReturnType<typeof setTimeout>;
  private drain?: () => void;

  private readonly status: (state: HeadsetReadiness) => void;
  private readonly fail: (message: string) => void;
  private readonly timeout: number;
  private readonly onBoot?: () => void;

  constructor(address: string, status: (state: HeadsetReadiness) => void, fail: (message: string) => void, timeout = MAX_STARTUP_MS, onBoot?: () => void) {
    this.status = status;
    this.fail = fail;
    this.timeout = timeout;
    this.onBoot = onBoot;
    this.address = new URL(address);
    this.address.searchParams.set('app-immersive-run', this.token);
    this.publish();
  }

  private publish(): void {
    clearTimeout(this.leaseTimer);
    if (this.stopped) return;
    const frameDocument = this.phase === 'immersive' ? this.owner?.receipt : undefined;
    this.status({ stage: this.phase, pageLoaded: this.pageLoaded, frameReady: !!frameDocument, ...(frameDocument ? { frameDocument } : {}), ...(this.mrFallback ? { mrFallback: true } : {}), ...(this.inputs ? { inputs: this.inputs } : {}) });
    if (!this.owner || (this.phase !== 'session' && this.phase !== 'immersive')) return;
    // Lease expiry retires frame readiness, not the loaded page. Resume the frame deadline on the next lease.
    this.leaseTimer = setTimeout(() => {
      if (this.phase === 'session') { clearTimeout(this.deadline); this.deadline = undefined; }
      this.status({ stage: this.phase, pageLoaded: this.pageLoaded, frameReady: false, ...(this.mrFallback ? { mrFallback: true } : {}), ...(this.inputs ? { inputs: this.inputs } : {}) });
    }, Math.max(0, this.owner.until - Date.now()));
    this.leaseTimer.unref();
  }

  private arm(message: string | (() => string)): void {
    clearTimeout(this.deadline);
    this.deadline = setTimeout(() => this.fail(typeof message === 'string' ? message : message()), this.timeout);
    this.deadline.unref();
  }

  browserLaunchAccepted(browser: string): void {
    if (this.stopped || this.phase !== 'opening' || this.deadline) return;
    this.arm(() => this.pageStarted ? PAGE_NOT_READY
      : `The headset accepted the launch, but ${browser} did not report loading the app.`);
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
    const automatic = this.address.searchParams.get('app-headset-entry') === 'runtime';
    if (automatic && ['script-error', 'page-error', 'page-rejection'].includes(String(input.stage))) return 204;
    if (input.stage === 'boot') {
      if (this.phase === 'opening' && !owner && !this.pageStarted) {
        this.pageStarted = true;
        this.onBoot?.();
        if (!this.deadline) this.arm(PAGE_NOT_READY);
      }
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
        this.owner = { id, receipt: randomUUID(), until: now + LEASE_MS, left: false };
        clearTimeout(this.deadline); this.deadline = undefined;
        this.phase = 'enter';
        this.pageLoaded = true;
      } else owner.until = now + LEASE_MS;
      this.publish();
      return 204;
    }
    if (!owner || owner.id !== id || owner.left) return 404;
    if (input.stage === 'lease') {
      owner.until = now + LEASE_MS;
      if (this.phase === 'session' && !this.deadline) this.arm(NO_FRAME);
      this.publish();
      return 204;
    }
    if (now >= owner.until) return 404;
    const seen = /^inputs:(\d{1,2}):(\d{1,2}):(\d{1,2})$/.exec(String(input.stage));
    if (seen) {
      // A refused report ends the page's session, so one outside a session is ignored, not refused.
      if (this.phase !== 'session' && this.phase !== 'immersive') return 204;
      this.inputs = { hands: Number(seen[1]), controllers: Number(seen[2]), tracked: Number(seen[3]) };
      this.publish();
      return 204;
    }
    if (input.stage === 'xr-requested') return automatic && this.phase === 'enter' ? 204 : 404;
    switch (input.stage) {
      case 'session':
        if (this.phase === 'session') return 204;
        if (this.phase !== 'enter') return 404;
        this.phase = 'session';
        this.arm(NO_FRAME);
        break;
      case 'frame':
        if (this.phase === 'immersive') return 204;
        if (this.phase !== 'session') return 404;
        clearTimeout(this.deadline); this.deadline = undefined;
        this.phase = 'immersive';
        break;
      case 'exited':
        if (this.phase === 'enter') return 204;
        if (this.phase !== 'session' && this.phase !== 'immersive') return 404;
        clearTimeout(this.deadline); this.deadline = undefined;
        this.phase = 'enter';
        this.inputs = null;
        break;
      // The page's own choice of session for this document, so only the run that holds the token can change it.
      case 'mr-fallback': case 'mr-active':
        this.mrFallback = input.stage === 'mr-fallback';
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
    clearTimeout(this.leaseTimer);
  }

  /** Give a responsive document its next poll to end XR before taking away the tunnel. Never wait beyond its lease. */
  async drained(maxWaitMs: number): Promise<void> {
    const remaining = Math.min(maxWaitMs, (this.owner?.until ?? 0) - Date.now());
    if (remaining <= 0) return;
    await new Promise<void>(resolve => {
      const timer = setTimeout(() => { this.drain = undefined; resolve(); }, remaining);
      this.drain = () => { clearTimeout(timer); this.drain = undefined; resolve(); };
    });
  }
}

/** The boot report distinguishes a page that began loading from a browser that never reached the app. */
export function headsetPreviewHead(dev = false): string {
  return `<script>(()=>{
    const q=new URLSearchParams(location.search), token=q.get('app-immersive-run');
    if(top!==window||!token)return;
    if(q.get('app-headset-entry')==='runtime'&&location.origin==='http://localhost:8444') {
      const sent=new Set();
      const report=stage=>{
        if(sent.has(stage))return;
        sent.add(stage);
        fetch('/api/headset/frame',{method:'POST',credentials:'same-origin',keepalive:true,referrerPolicy:'origin',body:JSON.stringify({token,stage})}).catch(()=>{});
      };
      addEventListener('error',e=>{
        if(e.target instanceof HTMLScriptElement)report('script-error');
        else if(e instanceof ErrorEvent)report('page-error');
      },true);
      addEventListener('unhandledrejection',()=>report('page-rejection'));
      report('boot');return;
    }
    if(q.get('app-headset-entry')!=='manual')return;
    try {
      const p=new URL(q.get('app-preview-panel'));
      if(p.protocol!=='http:'||p.hostname!=='127.0.0.1'||!p.port||p.username||p.password)return;
      fetch(new URL('/api/headset/frame',p),{method:'POST',credentials:'omit',referrerPolicy:'origin',body:JSON.stringify({token,stage:'boot'})}).catch(()=>{});
    } catch {}
  })()</script>` + (dev ? `<script type="module">
    if(new URLSearchParams(location.search).get('app-headset-entry')==='runtime'&&location.origin==='http://localhost:8444') {
      import('/@vite/client').then(({createHotContext})=>{
        createHotContext('/__xrb-headset').on('vite:beforeFullReload',()=>{
          fetch('/__xrb-headset/reload',{method:'POST',keepalive:true}).catch(()=>{});
        });
      }).catch(()=>{});
    }
  </script>` : '');
}
