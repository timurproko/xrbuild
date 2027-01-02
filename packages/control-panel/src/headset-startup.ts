import { randomUUID } from 'node:crypto';
import type { HeadsetPowerReading } from './headset-adb.ts';

const MAX_STARTUP_MS = 30_000;
const LEASE_MS = 5_000;
const NO_FRAME = 'The headset entered XR but the app did not draw a frame. Check that the app uses the runtime animation loop.';
const PAGE_NOT_READY = 'The headset browser started loading the app, but the app did not finish starting.';
const documentId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
type HeadsetStage = 'opening' | 'enter' | 'session' | 'immersive';
/** `mrFallback`: the saved Mode is MR, the browser has no mixed reality, and the page runs in VR. Per run, never saved. */
export interface HeadsetReadiness { environmentSession?: number; environmentPage?: string; stage: HeadsetStage; pageLoaded: boolean; frameReady: boolean; automatic?: boolean; frameDocument?: string; mrFallback?: boolean; inputs?: HeadsetInputsSeen; diagnostic?: string; livePointer?: string; mode?: { requestId: string; mode: 'mr' | 'vr' }; modeAvailable?: boolean; modeUnavailableReason?: 'opt-out' | 'no-ar' | 'recovery'; vrRecovery?: boolean; enterBlocked?: boolean; frames?: HeadsetFrameTimes; frameDrops?: { count: number; largest: number; limit: number }; environmentLoadMs?: number }
/** The page's XR frame times since its session began, only from a page that carries the test's marker: non-empty 0.5 ms bins [bin, count] (the last bin is 100 ms and over), and the session's refresh rate when it reports one. */
export interface HeadsetFrameTimes { seq: number; frameRate: number | null; bins: [number, number][] }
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
  private diagnostic?: string;
  private livePointer?: string;
  private frames?: HeadsetFrameTimes;
  private frameDrops?: { count: number; largest: number; limit: number };
  private environmentLoadMs?: number;
  private inputs: HeadsetInputsSeen | null = null;
  private mode: HeadsetReadiness['mode'];
  private modeAvailable: boolean | undefined;
  private modeUnavailableReason: 'opt-out' | 'no-ar' | 'recovery' | undefined;
  private vrRecovery = false;
  private enterBlocked = false;
  /** Counts this page's accepted session starts and exits, each once however often its report is retried: the identity a live Environment choice and its poll reply belong to. */
  private environmentSession = 0;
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

  /** The gateway dropped a frame report for its size; the run state keeps the count so a missing reading can say why. */
  dropFrameReport(bytes: number, limit: number): void {
    this.frameDrops = { count: (this.frameDrops?.count ?? 0) + 1, largest: Math.max(this.frameDrops?.largest ?? 0, bytes), limit };
    this.publish();
  }

  private publish(): void {
    clearTimeout(this.leaseTimer);
    if (this.stopped) return;
    const frameDocument = this.phase === 'immersive' ? this.owner?.receipt : undefined;
    this.status({ stage: this.phase, pageLoaded: this.pageLoaded, frameReady: !!frameDocument, environmentSession: this.environmentSession, ...(this.owner && !this.owner.left ? { environmentPage: this.owner.id } : {}), ...(frameDocument ? { frameDocument } : {}), ...(this.mrFallback ? { mrFallback: true } : {}), ...(this.inputs ? { inputs: this.inputs } : {}), ...(this.diagnostic ? { diagnostic: this.diagnostic } : {}), ...(this.livePointer ? { livePointer: this.livePointer } : {}), ...(this.mode ? { mode: this.mode } : {}), ...(this.modeAvailable !== undefined ? { modeAvailable: this.modeAvailable } : {}), ...(this.modeUnavailableReason ? { modeUnavailableReason: this.modeUnavailableReason } : {}), ...(this.vrRecovery ? { vrRecovery: true } : {}), ...(this.enterBlocked ? { enterBlocked: true } : {}), ...(this.frames ? { frames: this.frames } : {}), ...(this.frameDrops ? { frameDrops: this.frameDrops } : {}), ...(this.environmentLoadMs !== undefined ? { environmentLoadMs: this.environmentLoadMs } : {}) });
    if (!this.owner || (this.phase !== 'session' && this.phase !== 'immersive')) return;
    // Lease expiry retires frame readiness, not the loaded page. Resume the frame deadline on the next lease.
    this.leaseTimer = setTimeout(() => {
      if (this.phase === 'session') { clearTimeout(this.deadline); this.deadline = undefined; }
      this.status({ stage: this.phase, pageLoaded: this.pageLoaded, frameReady: false, environmentSession: this.environmentSession, ...(this.owner && !this.owner.left ? { environmentPage: this.owner.id } : {}), ...(this.mrFallback ? { mrFallback: true } : {}), ...(this.inputs ? { inputs: this.inputs } : {}), ...(this.diagnostic ? { diagnostic: this.diagnostic } : {}), ...(this.livePointer ? { livePointer: this.livePointer } : {}), ...(this.mode ? { mode: this.mode } : {}), ...(this.modeAvailable !== undefined ? { modeAvailable: this.modeAvailable } : {}), ...(this.modeUnavailableReason ? { modeUnavailableReason: this.modeUnavailableReason } : {}), ...(this.vrRecovery ? { vrRecovery: true } : {}), ...(this.enterBlocked ? { enterBlocked: true } : {}), ...(this.frames ? { frames: this.frames } : {}), ...(this.frameDrops ? { frameDrops: this.frameDrops } : {}), ...(this.environmentLoadMs !== undefined ? { environmentLoadMs: this.environmentLoadMs } : {}) });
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
        this.environmentSession = 0;
        this.mode = undefined;
        this.modeAvailable = undefined;
        this.modeUnavailableReason = undefined;
        this.vrRecovery = false;
        this.enterBlocked = false;
        clearTimeout(this.deadline); this.deadline = undefined;
        this.phase = 'enter';
        this.diagnostic = undefined; this.livePointer = undefined; this.inputs = null; this.frames = undefined; this.environmentLoadMs = undefined;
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
    // The page says a live Environment color was drawn; the panel records it (`headsetFrame`).
    if (/^environment:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}:ok$/i.test(String(input.stage))) return this.phase === 'immersive' ? 204 : 404;
    const mode = /^mode:(mr|vr):([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(String(input.stage));
    if (mode) {
      if (this.phase !== 'immersive') return 404;
      this.mode = { mode: mode[1] as 'mr' | 'vr', requestId: mode[2]! };
      this.publish();
      return 204;
    }
    const diagnostic = typeof input.stage === 'string' && /^(diagnostic:\d{1,12}:[atx]{4}:(?:off|simple|realistic):(?:off|loaded|failed|pending|none):[01]:(?:-1|\d{1,8})(?::(?:-1|\d{1,8}))?)(?::p((?:\d{1,2},){5}(?:[01],){4}(?:(?:-1|\d{1,8}),){2}(?:(?:[0-9a-f]{6}|-),){2}(?:dot|ring|other|-),(?:\d{1,9},){3}\d{1,9}))?$/.exec(input.stage);
    if (diagnostic) {
      if (this.phase === 'immersive') { this.diagnostic = diagnostic[1]; this.livePointer = diagnostic[2]; this.publish(); }
      return 204;
    }
    const load = /^environment-load:(\d{1,8})$/.exec(String(input.stage));
    if (load) { if (this.phase === 'immersive') { this.environmentLoadMs = Number(load[1]); this.publish(); } return 204; }
    const timed = /^frames:(\d{1,9}):(\d{1,3}):((?:\d{1,3}x\d{1,9}(?:,|$))*)$/.exec(String(input.stage));
    if (timed) {
      if (this.phase === 'immersive') {
        const bins = timed[3]!.split(',').filter(Boolean).map(pair => pair.split('x').map(Number) as [number, number]);
        if (bins.every(([bin]) => bin <= 200)) { this.frames = { seq: Number(timed[1]), frameRate: Number(timed[2]) || null, bins }; this.publish(); }
      }
      return 204;
    }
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
        this.vrRecovery = false;
        this.enterBlocked = false;
        if (this.phase === 'session') return 204;
        if (this.phase !== 'enter') return 404;
        this.phase = 'session';
        this.environmentSession++;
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
        this.inputs = null; this.diagnostic = undefined; this.frames = undefined; this.environmentLoadMs = undefined;
        this.mode = undefined;
        this.environmentSession++;
        // A native session stays native for this page: its next session reports no capability of its own.
        if (this.modeUnavailableReason !== 'recovery' && this.modeUnavailableReason !== 'no-ar') this.modeAvailable = undefined;
        break;
      // The page's own choice of session for this document, so only the run that holds the token can change it.
      case 'vr-recovery':
        this.vrRecovery = true;
        this.modeAvailable = false;
        this.modeUnavailableReason = 'recovery';
        break;
      case 'mode-available': case 'mode-opt-out': case 'mode-no-ar':
        this.modeAvailable = input.stage === 'mode-available';
        this.modeUnavailableReason = input.stage === 'mode-opt-out' ? 'opt-out' : input.stage === 'mode-no-ar' ? 'no-ar' : undefined;
        break;
      // Only after the page's session ended: a refusal while a session runs is stale.
      case 'reenter-blocked':
        if (this.phase !== 'enter') return 204;
        this.enterBlocked = true;
        break;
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

export interface HeadsetWakeSource {
  power(): Promise<HeadsetPowerReading>;
  simulateWorn(): Promise<boolean>;
  handBack(): Promise<boolean>;
}
export interface HeadsetWakeOptions {
  /** False once the run was stopped or lost its connection. */
  live(): boolean;
  /** The proximity sensor is ours from now on. It must be recorded before any broadcast, so a crash cannot leave it ours for good; throwing means it was not. */
  taken(): void | Promise<void>;
  /** The hold ended; `handedBack` is false when the headset could not be reached, so the record stays for the next connect. */
  released(handedBack: boolean): void | Promise<void>;
  /** Names a step for the timing log only: never a status or message for the person. */
  event?(name: string): void;
  pollMs?: number;
}
const WAKE_POLL_MS = 1_000;
/** While the broadcast is refused it is sent again this often, counted in polls. */
const WAKE_RESEND_POLLS = 5;
/** A reading taken earlier in the run is used only this long; an awake reading can go stale as the headset's timer runs out. */
const READING_FRESH_MS = 2_000;

/**
 * Keeps an app from opening on a sleeping headset: opening on a sleeping Quest was observed to crash Meta's browser right away, with no page
 * request reaching the PC. An awake or unreadable headset passes after one read; a sleeping one is made to think it is worn
 * and polled until it is awake. Callers await `untilAwake` and open once on true; it never rejects.
 */
export class HeadsetWake {
  private readonly source: HeadsetWakeSource;
  private readonly o: HeadsetWakeOptions;
  private holding = false;
  private worn = false;
  private closed = false;
  private fenced = false;
  private lastWords = '';
  /** When the headset was last read as awake or unreadable, ms since epoch; callers re-read when it is older than they accept. */
  confirmedAt = 0;
  /** Broadcasts and hand-back never overlap, and each checks the run is still live, so no late wake lands after the hand-back. */
  private chain: Promise<unknown> = Promise.resolve();

  constructor(source: HeadsetWakeSource, options: HeadsetWakeOptions) { this.source = source; this.o = options; }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const next = this.chain.then(work, work);
    this.chain = next.catch(() => {});
    return next;
  }
  private get open(): boolean { return this.o.live() && !this.closed; }
  /** After the no-page deadline the sensor is back with the headset and no put-on is sent again; a start that knows the headset sleeps still waits, cancellably, for a positive awake reading. */
  expire(): Promise<void> { this.fenced = true; return this.release(); }
  private async read(): Promise<HeadsetPowerReading> {
    const reading = await this.source.power().catch((): HeadsetPowerReading => ({ state: 'unknown', words: 'unreadable' }));
    if (reading.words !== this.lastWords) { this.lastWords = reading.words; this.o.event?.(`headset power ${reading.words}`); }
    return reading;
  }
  private note(reading: HeadsetPowerReading): HeadsetPowerReading {
    if (reading.words !== this.lastWords) { this.lastWords = reading.words; this.o.event?.(`headset power ${reading.words}`); }
    return reading;
  }
  /** Sends the put-on inside the queue, and only while the sensor is recorded as ours. */
  private wake(): Promise<boolean> {
    return this.enqueue(async () => {
      if (!this.open || this.fenced) return false;
      if (!this.holding) {
        try { await this.o.taken(); } catch { this.o.event?.('proximity record not saved, put-on not sent'); return false; }
        this.holding = true;
        // Stop or the no-page deadline during the record write: the hold is ours to give back, but no put-on follows it.
        if (!this.open || this.fenced) return false;
      }
      return this.source.simulateWorn().catch(() => false);
    });
  }

  /** True when the app may open now; false when the run ended first. `prefetched` is a reading started earlier in the run. */
  async untilAwake(prefetched?: { reading: Promise<HeadsetPowerReading>; at: number }): Promise<boolean> {
    try {
      const reused = !!prefetched && Date.now() - prefetched.at <= READING_FRESH_MS;
      const first = reused ? await this.note(await prefetched!.reading) : await this.read();
      if (first.state !== 'asleep') { this.confirmedAt = reused ? prefetched!.at : Date.now(); return this.open; }
      this.worn = await this.wake();
      this.o.event?.(this.worn ? 'headset asleep, put-on simulated' : 'headset asleep, put-on not sent');
      for (let poll = 1; this.open; poll++) {
        await new Promise<void>(resolve => { const timer = setTimeout(resolve, this.o.pollMs ?? WAKE_POLL_MS); timer.unref(); });
        if (!this.open) break;
        // An unreadable reading while we know it slept is not awake: a connection that is truly gone ends the run instead.
        if ((await this.read()).state === 'awake') { this.confirmedAt = Date.now(); this.o.event?.('headset awake'); return this.open; }
        if (!this.worn && !this.fenced && poll % WAKE_RESEND_POLLS === 0) this.worn = await this.wake();
      }
    } catch { /* A gate that cannot read or write must not strand Play: the caller starts as it would with an unreadable headset. */
      this.confirmedAt = Date.now();
      return this.open;
    }
    return false;
  }

  /** Hands the proximity sensor back. Safe to call more than once; never rejects. */
  release(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.holding) return;
      this.holding = false;
      const handedBack = await this.source.handBack().catch(() => false);
      this.o.event?.(handedBack ? 'proximity sensor handed back' : 'proximity hand-back failed');
      await Promise.resolve().then(() => this.o.released(handedBack)).catch(() => {});
    });
  }
  /** Ends the hold for good: used when the run ends. */
  close(): Promise<void> { this.closed = true; return this.release(); }
}
