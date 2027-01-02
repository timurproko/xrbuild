import { showHeadsetEnded } from './headset-ended.ts';

type Report = 'unsupported' | 'rejected' | 'reenter-blocked' | 'renderer' | 'xr-requested' | 'session' | 'frame' | 'exited' | 'mr-fallback' | 'mr-active' | 'vr-recovery' | 'mode-available' | 'mode-opt-out' | 'mode-no-ar' | `diagnostic:${string}` | `inputs:${number}:${number}:${number}` | `mode:${'mr' | 'vr'}:${string}` | `frames:${string}` | `environment:${string}` | `environment-load:${number}`;

const loopback = (url: URL) => url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && !!url.port && !url.username && !url.password;

export function immersivePreview(): ManualImmersivePreview | null {
  if (typeof location === 'undefined' || typeof document === 'undefined' || !location.href) return null;
  const url = new URL(location.href), token = url.searchParams.get('app-immersive-run');
  if (token === null) return null;
  const entry = url.searchParams.get('app-headset-entry');
  const automatic = entry === 'runtime' && url.origin === 'http://localhost:8444';
  let endpoint: URL | null = null;
  try {
    const panel = new URL(automatic ? url.origin : url.searchParams.get('app-preview-panel') ?? '');
    if (window.top === window && /^[a-f0-9-]{36}$/.test(token) && loopback(url) && loopback(panel)) endpoint = new URL('/api/headset/frame', panel);
  } catch { /* An incomplete managed launch is not an ordinary, enterable preview. */ }
  return new ManualImmersivePreview(entry === 'manual' || automatic ? endpoint : null, token, automatic);
}

const LEASE_MS = 4_000; // Shorter than the panel's lease, measured from when the request left this document.
const CLOSE_GRACE_MS = 4_000;
/** Between polls while the panel cannot be reached after the page once held the lease: slower than a healthy poll, never giving up. */
const OFFLINE_POLL_MS = 3_000;
const TAB_OWNER = 'app.headset.owner';

class ManualImmersivePreview {
  private readonly id: string;
  /** The document's own name, which the panel compares with the page it accepted (see `watchHeadsetPointer`). */
  get pageId(): string { return this.id; }
  private previous: string | null = null;
  private until = 0;
  private stopped = false;
  private claimed = false;
  private busy = false;
  private polling = false;
  private drew = false;
  private timer?: ReturnType<typeof setTimeout>;
  private expiry?: ReturnType<typeof setTimeout>;
  private releaseLock?: () => void;
  private reports: Report[] = [];
  private changed = () => {};
  private endSession: () => Promise<void> = async () => {};
  private onEnded = () => {};
  private onLapse = () => {};
  /** The host's answer to a report of a drawn Environment: counted (204) or refused (205). A refusal does not end the page. */
  outcome: (stage: string, accepted: boolean) => void = () => {};
  private leave = () => { void this.end(true, true, CLOSE_GRACE_MS); };

  private readonly endpoint: URL | null;
  private readonly token: string;
  readonly automatic: boolean;

  constructor(endpoint: URL | null, token: string, automatic: boolean) {
    this.automatic = automatic;
    this.endpoint = endpoint;
    this.token = token;
    this.id = endpoint ? crypto.randomUUID() : '';
  }

  /** `onLapse` runs once the lease ran out and the session is ended; the lease renews if the panel answers again. */
  start(changed: () => void, endSession: () => Promise<void>, onEnded = () => {}, onLapse = () => {}): void {
    this.changed = changed;
    this.endSession = endSession;
    this.onEnded = onEnded;
    this.onLapse = onLapse;
    if (!this.endpoint) { void this.end(true); return; }
    try {
      const [run, id] = (sessionStorage.getItem(TAB_OWNER) ?? '').split(':');
      if (run === this.token) this.previous = id;
    } catch { /* no resumable tab identity */ }
    window.addEventListener('pagehide', this.leave);
    const begin = () => { this.polling = true; void this.poll(); };
    // Duplicate tabs can copy sessionStorage. The browser's origin-scoped lock prevents a second live tab from inheriting it.
    if (!navigator.locks) { begin(); return; }
    void navigator.locks.request(`app.headset.${this.token}`, { ifAvailable: true }, lock => {
      if (this.stopped) return;
      if (!lock) return this.end(true);
      begin();
      return new Promise<void>(resolve => { this.releaseLock = resolve; });
    }).catch(() => this.end(true));
  }

  usable(): boolean { return !this.stopped && Date.now() < this.until; }

  report(stage: Report): void {
    if (!this.endpoint || this.stopped) return;
    if (stage.startsWith('diagnostic:') && this.reports.some(report => report.startsWith('diagnostic:'))) return;
    // Only the newest histogram matters: an older one that has not left yet is a smaller count of the same frames.
    if (stage.startsWith('frames:')) this.reports = this.reports.filter(report => !report.startsWith('frames:'));
    this.reports.push(stage);
    void this.poll();
  }

  frame(): void {
    if (this.drew) return;
    this.drew = true;
    this.report('frame');
  }

  exited(): void { this.drew = false; this.report('exited'); }

  private send(stage: string): Promise<Response> {
    // The local same-origin launcher gateway issued an HttpOnly admission cookie with the document.
    // The manual Meta Browser path still authenticates to the panel without cookies.
    return fetch(this.endpoint!, { method: 'POST', credentials: this.automatic ? 'same-origin' : 'omit', keepalive: true, referrerPolicy: 'origin', signal: AbortSignal.timeout(2_000),
      body: JSON.stringify({ token: this.token, document: this.id, stage, ...(stage === 'loaded' && this.previous ? { previous: this.previous } : {}) }) });
  }

  private async poll(): Promise<void> {
    if (this.stopped || this.busy || !this.polling) return;
    this.busy = true;
    clearTimeout(this.timer);
    const sent = Date.now();
    try {
      const response = await this.send(this.claimed ? 'lease' : 'loaded');
      if (this.stopped) return;
      if (response.ok) {
        if (!this.claimed) {
          this.claimed = true;
          try { sessionStorage.setItem(TAB_OWNER, `${this.token}:${this.id}`); } catch { /* no resumable tab identity */ }
        }
        this.until = sent + LEASE_MS;
        clearTimeout(this.expiry);
        this.expiry = setTimeout(() => {
          this.changed();
          void this.endSession().catch(() => {}).then(() => { if (!this.stopped) this.onLapse(); });
        }, Math.max(0, this.until - Date.now()));
        this.changed();
        while (this.reports.length && this.usable()) {
          const sending = this.reports[0]!, report = await this.send(sending);
          const environment = sending.startsWith('environment:');
          if (report.status !== 204 && !(environment && report.status === 205)) { void this.end(true, false, CLOSE_GRACE_MS); return; }
          if (environment) this.outcome(sending, report.status === 204);
          // The one that was sent: a newer histogram may have replaced it in the queue meanwhile, and the next report must stay.
          const at = this.reports.indexOf(sending);
          if (at >= 0) this.reports.splice(at, 1);
        }
      } else if (response.status !== 409 && !(this.claimed && response.status >= 500)) {
        // A refusal (the run ended or the page was replaced) ends the page. A gateway that cannot reach the panel answers 5xx, as a dropped link does.
        void this.end(true, false, this.claimed ? CLOSE_GRACE_MS : 0); return;
      }
    } catch {
      // Once the page held the lease, a lost link is not the end of the run: the session is retired when the lease runs out, and the
      // panel's answer after the link returns (a refusal when the run ended meanwhile) decides. Before the first answer there is nothing to resume.
      if (!this.claimed && !this.usable()) { void this.end(true); return; }
    } finally {
      this.busy = false;
      if (!this.stopped) this.timer = setTimeout(() => void this.poll(), this.claimed && !this.usable() ? OFFLINE_POLL_MS : 750);
    }
  }

  private async end(show: boolean, navigating = false, graceMs = 0): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.expiry);
    window.removeEventListener('pagehide', this.leave);
    this.releaseLock?.();
    this.changed();
    if (show) setTimeout(() => { try { this.onEnded(); } finally { showHeadsetEnded(); } }, graceMs);
    const ended = this.endSession().catch(() => {});
    // During navigation, send immediately while the document can still make a keepalive request.
    if (!navigating) await ended;
    if (this.endpoint) void this.send('left').catch(() => {});
  }

  dispose(): void { void this.end(false); }
}
