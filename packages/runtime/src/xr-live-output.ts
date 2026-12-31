import type { HeadsetPointerChoice } from './headset-pointer-client.ts';

export class XrLiveOutput {
  switchable = false;
  appearance: 'mr' | 'vr' = 'mr';
  private request: HeadsetPointerChoice['mode'];
  private probe: HeadsetPointerChoice['modeProbe'];
  private reportedRequest = '';
  private reportedProbe = '';

  resetReport(): void { this.reportedRequest = ''; this.reportedProbe = ''; }

  apply(choice: HeadsetPointerChoice): void {
    if (this.switchable && choice.mode) { this.request = choice.mode; this.probe = undefined; }
    // A check only asks what the page shows now. The request stays so the next tracked frame still applies it.
    if (this.switchable && choice.modeProbe) this.probe = choice.modeProbe;
  }

  beforeFrame(): void {
    if (this.switchable && this.request) this.appearance = this.request.mode;
  }

  afterFrame(report: (stage: `mode:${'mr' | 'vr'}:${string}`) => void): void {
    const request = this.request;
    if (this.switchable && request && request.mode === this.appearance && request.requestId !== this.reportedRequest) {
      report(`mode:${request.mode}:${request.requestId}`);
      this.reportedRequest = request.requestId;
    }
    const probe = this.probe;
    if (this.switchable && probe && probe.requestId !== this.reportedProbe) {
      report(`mode:${this.appearance}:${probe.requestId}`);
      this.reportedProbe = probe.requestId;
    }
  }
}
