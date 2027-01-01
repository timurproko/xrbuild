// Read-only capture discovery. No acquisition, replay registration or file knowledge.
import type { RawHandPublicationBroker, RawSourceDescriptor } from './raw-hand-publications.ts';
import type { WebXrHandBroker, WebXrSourceDescriptor } from './webxr-hand-publications.ts';
import type { DeliveredAppInputBroker, DeliveredSource } from './delivered-app-input.ts';
export interface InputCaptureTargetState {
  targetId: string; targetEpoch: string; sessionId: string; headerId: string;
  /** The platform the run is on, when the run says; a take records it as where it came from. */
  platform?: 'browser' | 'desktop' | 'station' | 'headset';
  /** The running app's name, the one its photos take; a take is named after it. A standalone Hands session has none. */
  appName?: string;
  kind: 'app' | 'hands'; running: boolean; paused: boolean; pauseKnown?: boolean; changedAtMs: number; enabledKinds: string[];
}
export interface InputCaptureTarget extends InputCaptureTargetState { sources: RawSourceDescriptor[]; deliveredSources?: DeliveredSource[]; webxrSources?: WebXrSourceDescriptor[] }
export interface InputCaptureSnapshot { version: 1; revision: number; nowMs: number; targets: InputCaptureTarget[] }
export interface InputCaptureTargetsV1 {
  readonly version: 1;
  snapshot(): InputCaptureSnapshot;
  subscribe(listener: (state: InputCaptureSnapshot) => void): () => void;
}
export class InputCaptureTargets {
  private revision = 0; private signature = ''; private closed = false;
  private listeners = new Set<(value: InputCaptureSnapshot) => void>();
  private timer: ReturnType<typeof setInterval>; private stopRaw: () => void; private stopDelivered: () => void = () => {};
  private delivered?: Pick<DeliveredAppInputBroker,'sources'|'subscribeSources'>; private webxr?: Pick<WebXrHandBroker,'sources'|'subscribeSources'>; private stopWebxr: () => void = () => {};
  private raw: Pick<RawHandPublicationBroker,'sources'|'subscribeSources'>; private read: () => InputCaptureTargetState[]; private now: () => number;
  constructor(raw: Pick<RawHandPublicationBroker,'sources'|'subscribeSources'>, read: () => InputCaptureTargetState[], now = () => performance.now(), delivered?: Pick<DeliveredAppInputBroker,'sources'|'subscribeSources'>, webxr?: Pick<WebXrHandBroker,'sources'|'subscribeSources'>) {
    this.webxr=webxr;this.raw=raw;this.read=read;this.now=now;this.delivered=delivered;
    this.stopRaw = raw.subscribeSources(() => this.refresh());
    if(webxr)this.stopWebxr=webxr.subscribeSources(() => this.refresh());
    if(delivered)this.stopDelivered=delivered.subscribeSources(() => this.refresh());
    this.timer = setInterval(() => this.refresh(), 25); this.timer.unref();
  }
  snapshot(): InputCaptureSnapshot {
    const sources = this.raw.sources().sources, digital = this.delivered?.sources().sources, webxr = this.webxr?.sources().sources;
    return { version: 1, revision: this.revision, nowMs: this.now(), targets: this.read().slice(0,32).map(t => ({ ...structuredClone(t), sources: sources.filter(s => s.targetId === t.targetId && s.sessionId === t.sessionId && s.kind === t.kind),
      ...(webxr ? { webxrSources: structuredClone(webxr.filter(s => t.kind === 'app' && s.targetId === t.targetId && s.sessionId === t.sessionId)) } : {}),
      ...(digital ? { deliveredSources: structuredClone(digital.filter(s => t.kind === 'app' && s.targetId === t.targetId && s.runEpoch === t.targetEpoch && s.runEpoch === t.sessionId)) } : {}) })) };
  }
  changed() { this.refresh(); }
  private refresh() {
    if(this.closed||!this.listeners.size)return; const signature=JSON.stringify(this.snapshot().targets);
    if(signature===this.signature)return;this.signature=signature;this.revision++;
    for(const listener of this.listeners)try{listener(this.snapshot());}catch{/* metadata listeners never affect live input */}
  }
  capability(scope: { signal: AbortSignal }): InputCaptureTargetsV1 {
    const guard=()=>{if(this.closed||scope.signal.aborted)throw new Error('owner-retired');};
    return Object.freeze({version:1 as const,snapshot:()=>{guard();return this.snapshot();},subscribe:(listener:(value:InputCaptureSnapshot)=>void)=>{
      guard();if(this.listeners.size>=32)throw new Error('Capture listener bound');
      const wrapped=(value:InputCaptureSnapshot)=>{if(!scope.signal.aborted)listener(value);};
      const stop=()=>{this.listeners.delete(wrapped);scope.signal.removeEventListener('abort',stop);};
      this.listeners.add(wrapped);scope.signal.addEventListener('abort',stop,{once:true});try{wrapped(this.snapshot());}catch{}return stop;
    }});
  }
  close(){if(this.closed)return;this.closed=true;clearInterval(this.timer);this.stopRaw();this.stopDelivered();this.stopWebxr();this.listeners.clear();}
}
