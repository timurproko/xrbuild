import type { HeadsetPointerChoice } from './headset-pointer-client.ts';

export class XrLiveOutput {
  switchable = false;
  appearance: 'mr' | 'vr' = 'mr';
  private request: HeadsetPointerChoice['mode'];
  private probe: HeadsetPointerChoice['modeProbe'];
  private reported = '';

  resetReport(): void { this.reported = ''; }

  apply(choice: HeadsetPointerChoice): void {
    if (this.switchable && choice.mode) { this.request = choice.mode; this.probe = undefined; }
    if (this.switchable && choice.modeProbe) { this.request = undefined; this.probe = choice.modeProbe; }
  }

  beforeFrame(): void {
    if (this.switchable && this.request) this.appearance = this.request.mode;
  }

  afterFrame(report: (stage: `mode:${'mr' | 'vr'}:${string}`) => void): void {
    const request = this.request;
    if (this.switchable && request && request.mode === this.appearance && request.requestId !== this.reported) {
      report(`mode:${request.mode}:${request.requestId}`);
      this.reported = request.requestId;
    }
    const probe = this.probe;
    if (this.switchable && probe && probe.requestId !== this.reported) {
      report(`mode:${this.appearance}:${probe.requestId}`);
      this.reported = probe.requestId;
    }
  }
}
