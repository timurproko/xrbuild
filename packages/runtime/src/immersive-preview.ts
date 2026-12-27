type Stage = 'loaded' | 'unsupported' | 'rejected' | 'renderer' | 'session' | 'frame' | 'reload';
type Report = Exclude<Stage, 'loaded' | 'reload'> | 'exited';

const loopback = (url: URL) => url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && !!url.port && !url.username && !url.password;

export function immersivePreview(): ImmersivePreview | ManualImmersivePreview | null {
  if (typeof location === 'undefined' || typeof document === 'undefined' || !location.href) return null;
  const url = new URL(location.href), token = url.searchParams.get('app-immersive-run');
  if (token === null) return null;
  const manual = url.searchParams.get('app-headset-entry') === 'manual';
  let endpoint: URL | null = null;
  try {
    const panel = new URL(url.searchParams.get('app-preview-panel') ?? '');
    if (window.top === window && /^[a-f0-9-]{36}$/.test(token) && loopback(url) && loopback(panel)) endpoint = new URL('/api/headset/frame', panel);
  } catch { /* An incomplete managed launch is not an ordinary, enterable preview. */ }
  return manual ? new ManualImmersivePreview(endpoint, token) : endpoint ? new ImmersivePreview(endpoint, token) : null;
}

const LEASE_MS = 4_000; // Shorter than the panel's lease, measured from when the request left this document.
const ENDED = 'This run has ended. Start it again in XR Build.';
const TAB_OWNER = 'app.headset.owner';

class ManualImmersivePreview {
  readonly manual = true;
  private readonly id = crypto.randomUUID();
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
  private leave = () => { void this.end(true, true); };

  private readonly endpoint: URL | null;
  private readonly token: string;

  constructor(endpoint: URL | null, token: string) {
    this.endpoint = endpoint;
    this.token = token;
  }

  start(changed: () => void, endSession: () => Promise<void>): void {
    this.changed = changed;
    this.endSession = endSession;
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
    return fetch(this.endpoint!, { method: 'POST', credentials: 'omit', keepalive: true, referrerPolicy: 'origin', signal: AbortSignal.timeout(2_000),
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
        this.expiry = setTimeout(() => { this.changed(); void this.endSession().catch(() => {}); }, Math.max(0, this.until - Date.now()));
        this.changed();
        while (this.reports.length && this.usable()) {
          const report = await this.send(this.reports[0]!);
          if (report.status !== 204) { void this.end(true); return; }
          this.reports.shift();
        }
      } else if (response.status !== 409) {
        void this.end(true); return;
      }
    } catch {
      if (!this.usable()) { void this.end(true); return; }
    } finally {
      this.busy = false;
      if (!this.stopped) this.timer = setTimeout(() => void this.poll(), 750);
    }
  }

  private async end(show: boolean, navigating = false): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.expiry);
    window.removeEventListener('pagehide', this.leave);
    this.releaseLock?.();
    this.changed();
    if (show) {
      const notice = document.createElement('p');
      notice.setAttribute('role', 'status');
      notice.dataset.appHeadsetEnded = '';
      Object.assign(notice.style, { position: 'fixed', bottom: '24px', left: '16px', right: '16px', zIndex: '2147483647', padding: '12px', textAlign: 'center', color: '#fff', background: '#20242b', font: '16px system-ui' });
      notice.textContent = ENDED;
      document.body.append(notice);
    }
    const ended = this.endSession().catch(() => {});
    // During navigation, send immediately while the document can still make a keepalive request.
    if (!navigating) await ended;
    if (this.endpoint) void this.send('left').catch(() => {});
  }

  dispose(): void { void this.end(false); }
}

class ImmersivePreview {
  readonly manual = false;
  private button: HTMLButtonElement | null = null;
  private sending = Promise.resolve();
  private shown = false;
  private onReload = () => this.report('reload');
  private readonly endpoint: URL;
  private readonly token: string;

  constructor(endpoint: URL, token: string) {
    this.endpoint = endpoint;
    this.token = token;
    document.addEventListener('app-preview-full-reload', this.onReload);
    this.report('loaded');
  }

  entry(enter: () => void): void {
    const button = document.createElement('button');
    button.hidden = true;
    button.type = 'button';
    button.dataset.appImmersiveEntry = '';
    button.addEventListener('click', enter, { once: true });
    document.body.append(button);
    this.button = button;
  }

  report(stage: Stage): void {
    // Requests can arrive out of order if the renderer draws before the session report reaches the panel.
    this.sending = this.sending.then(async () => {
      await fetch(this.endpoint, { method: 'POST', credentials: 'omit', keepalive: true, referrerPolicy: 'origin',
        body: JSON.stringify({ token: this.token, stage }) });
    }).catch(() => undefined);
  }

  frame(): void {
    if (this.shown) return;
    this.shown = true;
    this.report('frame');
  }

  dispose(): void {
    document.removeEventListener('app-preview-full-reload', this.onReload);
    this.button?.remove();
  }
}
