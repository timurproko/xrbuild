import { randomUUID } from 'node:crypto';
import { HeadsetError } from './headset-adb.ts';

const MAX_STARTUP_MS = 30_000;

export function headsetPreviewHead(dev: boolean): string {
  const cover = '<script>if(new URLSearchParams(location.search).has("app-immersive-run"))document.documentElement.style.visibility="hidden"</script>';
  // Vite dispatches this before navigating away, while the app can still send its run-bound reload report.
  return cover + (dev ? '<script type="module">import.meta.hot?.on("vite:beforeFullReload",()=>document.dispatchEvent(new Event("app-preview-full-reload")))</script>' : '');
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
