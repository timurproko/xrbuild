// The native launch reply is not proof of page admission or immersion. Keep distinct checkpoints for the fallback log.
const WINDOWS = { built: { idle: 10_000, limit: 10_000 }, dev: { idle: 10_000, limit: 45_000 } } as const;
const LABEL = {
  launch: 'waiting for the device', dal: 'association served', document: 'app document requested', html: 'app document served',
  boot: 'page started', module: 'Dev modules loading', loaded: 'runtime connected', 'xr-requested': 'WebXR requested',
  session: 'immersive session accepted', frame: 'first immersive frame',
} as const;
const ERROR = {
  'document-error': 'could not serve the app document', 'module-error': 'a Dev script could not be served',
  'frame-auth': 'the page startup report did not have the gateway admission cookie',
  'script-error': 'the page could not load a script', 'page-error': 'the page reported a script exception',
  'page-rejection': 'the page reported an unhandled rejection',
} as const;
type Milestone = keyof typeof LABEL;
const MILESTONES = Object.keys(LABEL);
type Diagnostic = keyof typeof ERROR;
export class HeadsetRuntimeTimeout extends Error {}
export type HeadsetGatewayActivity = (stage: 'dal' | 'document' | 'html' | 'module' | 'document-error' | 'module-error' | 'frame-auth', uniqueModule?: string) => void;

export class HeadsetRuntimeProgress {
  private readonly started: number;
  private lastProgress: number;
  private stage: Milestone = 'launch';
  private diagnostic?: Diagnostic;
  private readonly modules = new Set<string>();
  private readonly seen = new Set<Milestone>();

  constructor(mode: 'built' | 'dev', now: () => number = performance.now.bind(performance), windows: { idle: number; limit: number } = WINDOWS[mode]) {
    this.now = now; this.windows = windows;
    this.started = this.lastProgress = now();
  }
  private readonly now: () => number;
  private readonly windows: { idle: number; limit: number };

  /** True only for the first observation of a stage, for the launch timeline. */
  mark(event: Milestone | Diagnostic, uniqueModule?: string): boolean {
    if (event in ERROR) { this.diagnostic = event as Diagnostic; return false; }
    const stage = event as Milestone, first = !this.seen.has(stage);
    if (stage === 'module') {
      if (!uniqueModule || this.modules.has(uniqueModule) || this.modules.size >= 4096) return false;
      this.modules.add(uniqueModule);
    } else if (!first) return false;
    this.seen.add(stage);
    if (MILESTONES.indexOf(stage) > MILESTONES.indexOf(this.stage)) this.stage = stage;
    this.lastProgress = this.now();
    return first;
  }

  get pageStarted(): boolean { return this.seen.has('document') || this.seen.has('boot') || this.seen.has('loaded'); }

  describe(): string {
    const seconds = ((this.now() - this.started) / 1000).toFixed(1);
    const idle = ((this.now() - this.lastProgress) / 1000).toFixed(1);
    const modules = this.modules.size ? `; ${this.modules.size} Dev scripts served` : '';
    return `${LABEL[this.stage]} after ${seconds}s (${idle}s since progress)${modules}${this.diagnostic ? `; ${ERROR[this.diagnostic]}` : ''}`;
  }

  async wait<T>(work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stalled = new Promise<never>((_, reject) => {
      const check = () => {
        const elapsed = this.now() - this.started, idle = this.now() - this.lastProgress;
        if (elapsed >= this.windows.limit) return reject(new HeadsetRuntimeTimeout('XR Build Dev reached its startup time limit'));
        if (idle >= this.windows.idle) return reject(new HeadsetRuntimeTimeout('XR Build Dev stopped making startup progress'));
        timer = setTimeout(check, Math.max(1, Math.min(this.windows.limit - elapsed, this.windows.idle - idle)));
      };
      check();
    });
    try { return await Promise.race([work, stalled]); }
    finally { clearTimeout(timer); }
  }
}
