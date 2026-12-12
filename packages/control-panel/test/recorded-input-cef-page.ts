// Browser bundle for the real CEF fixture. Synthetic sinks prove mechanics, never kind fidelity.
import { connectNativeRecordedInput, type ManagedInputKindAdapter } from '@app/runtime/core';
import type { RecordedInputTrack } from '@app/runtime/recorded-input';
declare const __RECORDED_INPUT_FIXTURE_TRACKS__: RecordedInputTrack[];
const tracks = __RECORDED_INPUT_FIXTURE_TRACKS__; // injected from the published shared fixture by its Node owner
import type { RecordedInputIdentity } from '@app/runtime/recorded-input';
const host = (globalThis as any).__APP_HOST__;
const gates = new Set<string>(), unready = new Set<string>(), unavailable = new Set<string>(), effects: object[] = [], entered: object[] = [];
const blocked = new Map<string, { promise: Promise<void>; resolve(): void }>();
let releaseIdentity: RecordedInputIdentity | undefined, forge = false, foreign: boolean | undefined, polling = false, lastCommand = 0;
const snapshot = () => ({ page: location.pathname, gates: [...gates], effects, entered, foreign, lastCommand, blocked: [...blocked.keys()], renderTicks: 0, hostKeys: Object.keys(host ?? {}) });
const report = () => void fetch('/fixture-trace', { method: 'POST', body: JSON.stringify(snapshot()) }).catch(() => {});
const identity = (r: RecordedInputIdentity) => ({ targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch });
const adapters: ManagedInputKindAdapter[] = tracks.map(track => ({ kind: track.kind,
  support: () => [{ schema: track.schema, mode: track.mode, available: !unavailable.has(track.kind), reason: unavailable.has(track.kind) ? 'fixture-unavailable' : '' }],
  prepare(b) { b.assertCurrent(); },
  gate(b) { b.assertCurrent(); gates.add(track.kind); },
  async adopt(b) { b.assertCurrent(); effects.push({ role: 'adopt', kind: track.kind }); report(); },
  async consume(b) {
    const entry = { role: 'consume', kind: track.kind, sequence: b.request.sequence, cancelled: false }; entered.push(entry);
    b.signal.addEventListener('abort', () => { entry.cancelled = true; report(); }, { once: true }); report();
    await blocked.get(track.kind)?.promise; b.assertCurrent();
    effects.push({ role: 'consume', kind: track.kind, sequence: b.request.sequence, event: b.request.event, mappedTimeMs: b.request.mappedTimeMs }); report(); return 'ready';
  },
  async control(b) { b.assertCurrent(); effects.push({ role: 'control', action: b.request.action, kind: track.kind }); report(); return 'ready'; },
  async release(b) { b.assertCurrent(); releaseIdentity = identity(b.request); if (!unready.has(track.kind)) gates.delete(track.kind); effects.push({ role: 'release', kind: track.kind }); report(); return { resynced: !unready.has(track.kind) }; },
}));
const driver = connectNativeRecordedInput(host ? {
  recordedInputListen: callback => host.recordedInputListen(callback),
  recordedInputSend(message) {
    const packet = JSON.parse(message);
    if (forge && packet.type === 'reply' && packet.ack?.role === 'consume') { forge = false; packet.ack.role = 'control'; }
    return host.recordedInputSend(JSON.stringify(packet));
  },
} : null, adapters);
report();
setInterval(async () => {
  if (polling) return; polling = true;
  try {
    const commands = await (await fetch(`/fixture-command?page=${encodeURIComponent(location.pathname)}`)).json();
    for (const command of commands) {
      if (command.type === 'block') { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); blocked.set(command.kind, { promise, resolve }); }
      if (command.type === 'unblock') { blocked.get(command.kind)?.resolve(); blocked.delete(command.kind); }
      if (command.type === 'unavailable') { unavailable.add(command.kind); driver!.refreshSupport(); }
      if (command.type === 'unready') for (const t of tracks) unready.add(t.kind);
      if (command.type === 'resync' && releaseIdentity) { for (const kind of unready) { gates.delete(kind); driver!.acknowledgeLiveResync(releaseIdentity, kind); } unready.clear(); }
      if (command.type === 'forge-role') forge = true;
      if (command.type === 'navigate') location.href = command.url;
      if (command.type === 'hash') location.hash = 'retired-document';
      if (command.type === 'foreign-frame') {
        const frame = document.createElement('iframe'); document.body.append(frame);
        foreign = await new Promise<boolean>(resolve => {
          const receive = (event: MessageEvent) => { if (event.source === frame.contentWindow && event.data?.fixtureForeign === true) { window.removeEventListener('message', receive); resolve(event.data.accepted); } };
          window.addEventListener('message', receive);
          frame.srcdoc = `<script>setTimeout(()=>{const accepted=parent.__APP_HOST__.recordedInputSend(JSON.stringify({version:1,type:'fault',error:'foreign-frame'}));parent.postMessage({fixtureForeign:true,accepted},'*')},0)</script>`;
        });
        frame.remove();
      }
      if (command.type === 'done') console.log('FIXTURE_DONE');
      lastCommand = command.id; report();
    }
  } catch { /* fixture teardown closes its loopback server */ }
  finally { polling = false; }
}, 15);
