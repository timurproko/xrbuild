type Stage = 'loaded' | 'unsupported' | 'rejected' | 'renderer' | 'session' | 'frame' | 'reload';

const loopback = (url: URL) => url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && !!url.port && !url.username && !url.password;

export function immersivePreview(): ImmersivePreview | null {
  if (typeof location === 'undefined' || typeof document === 'undefined' || !location.href) return null;
  try {
    const url = new URL(location.href), token = url.searchParams.get('app-immersive-run');
    if (!token || !/^[a-f0-9-]{36}$/.test(token) || !loopback(url)) return null;
    const panel = new URL(url.searchParams.get('app-preview-panel') ?? '');
    return loopback(panel) ? new ImmersivePreview(new URL('/api/headset/frame', panel), token) : null;
  } catch { return null; }
}

class ImmersivePreview {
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
