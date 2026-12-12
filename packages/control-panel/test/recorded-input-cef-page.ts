// Browser bundle for the real CEF fixture. Synthetic sinks prove mechanics, never kind fidelity.
import { connectNativeRecordedInput, createNativeKeyboardAdapter, createNativeMouseAdapter, type ManagedInputKindAdapter, type NativeKindLanes, type NativeMouseLane } from '@app/runtime/core';
import type { RecordedInputTrack } from '@app/runtime/recorded-input';
declare const __RECORDED_INPUT_FIXTURE_TRACKS__: RecordedInputTrack[];
// Mouse mode binds the REAL managed mouse adapter to the real native sink; other kinds stay synthetic.
declare const __RECORDED_INPUT_FIXTURE_MOUSE__: boolean;
const mouseMode = __RECORDED_INPUT_FIXTURE_MOUSE__;
// Keyboard mode: real editable fields (text, textarea, contenteditable, password) observed by ordinary app listeners.
declare const __RECORDED_INPUT_FIXTURE_KEYBOARD__: boolean;
const keyboardMode = __RECORDED_INPUT_FIXTURE_KEYBOARD__;
const dom: object[] = [], sdkCancels: string[] = [];
let preventKey = false, preventInput = false, fields: Record<string, HTMLElement> = {};
let painted = false, preventDown = false, forgeEarly = false, lastRequest: any, surface: HTMLElement | undefined, scroller: HTMLElement | undefined;
if (mouseMode) {
  document.documentElement.style.cssText = 'margin:0;height:100%;overflow:hidden';
  document.body.style.cssText = 'margin:0;height:100%;overflow:hidden';
  surface = document.createElement('div'); surface.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;touch-action:none;user-select:none';
  scroller = document.createElement('div'); scroller.style.cssText = 'position:absolute;left:50%;top:0;width:50%;height:100%;overflow-y:scroll';
  const tall = document.createElement('div'); tall.style.height = '20000px'; scroller.append(tall); surface.append(scroller); document.body.append(surface);
  // Chromium drops input before a document's first contentful paint: draw real content.
  surface.style.background = '#123'; tall.textContent = 'Recorded mouse fixture'; tall.style.color = '#fff';
  for (const type of ['pointerdown','pointerup','pointermove','mousemove','pointercancel','mousedown','mouseup','click','auxclick','dblclick','contextmenu','wheel','gotpointercapture','lostpointercapture']) {
    surface.addEventListener(type, (e: any) => {
      if (type === 'pointerdown' && e.isTrusted) surface!.setPointerCapture(e.pointerId);
      if (preventDown && (type === 'pointerdown' || type === 'mousedown')) e.preventDefault();
      dom.push({ type, trusted: e.isTrusted, button: e.button, buttons: e.buttons, x: e.clientX, y: e.clientY, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey,
        deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, tagged: e.recordedInputCancel === true, target: scroller!.contains(e.target) ? 'scroller' : 'surface' });
      if (dom.length > 400) dom.splice(0, dom.length - 400);
      if (!['pointermove','mousemove'].includes(type)) report();
    }, { passive: type === 'wheel' });
  }
  scroller.addEventListener('scroll', () => report());
  // Real input is hit-tested against composited frames: report once two frames have been produced.
  requestAnimationFrame(() => requestAnimationFrame(() => { painted = true; report(); }));
}
if (keyboardMode) {
  document.body.style.cssText = 'margin:0;background:#123;color:#fff';
  const make = (id: string, html: string) => { const holder = document.createElement('div'); holder.innerHTML = html; const el = holder.firstElementChild as HTMLElement; el.id = id; document.body.append(el); fields[id] = el; return el; };
  make('text', '<input type="text" autocomplete="off">'); make('area', '<textarea></textarea>'); make('editable', '<div contenteditable="true" style="min-height:2em"></div>');
  make('secret', '<input type="password" autocomplete="off">'); make('button', '<button type="button">Activate</button>');
  fields.button.addEventListener('click', e => { dom.push({ type: 'activate', trusted: e.isTrusted, target: 'button' }); report(); });
  // Implicit submission: Enter in a single-line field of a form with a submit button (a keypress-dependent default).
  const form = make('form', '<form><input type="text" autocomplete="off"><button type="submit">Send</button></form>');
  fields.formText = form.querySelector('input')!; fields.formText.id = 'formText'; delete fields.form;
  form.addEventListener('submit', e => { e.preventDefault(); dom.push({ type: 'submit', trusted: e.isTrusted, target: 'form' }); report(); });
  // A tall page: Space on the body scrolls it (another keypress default).
  const tall = document.createElement('div'); tall.style.height = '4000px'; document.body.append(tall);
  for (const type of ['keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend', 'focus', 'blur']) {
    window.addEventListener(type, (e: any) => {
      if (type === 'keydown' && preventKey) e.preventDefault();
      if (type === 'beforeinput' && preventInput) e.preventDefault();
      dom.push({ type, trusted: e.isTrusted, key: e.key, code: e.code, location: e.location, repeat: e.repeat, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey,
        caps: typeof e.getModifierState === 'function' ? e.getModifierState('CapsLock') : undefined, inputType: e.inputType, data: e.data, composing: e.isComposing,
        target: (e.target as HTMLElement)?.id || (e.target === window ? 'window' : (e.target as any)?.nodeName), prevented: e.defaultPrevented, tagged: e.recordedInputCancel === true });
      if (dom.length > 600) dom.splice(0, dom.length - 600);
      report();
    }, { capture: false });
  }
  fields.text.focus();
  requestAnimationFrame(() => requestAnimationFrame(() => { painted = true; report(); }));
}
const tracks = __RECORDED_INPUT_FIXTURE_TRACKS__; // injected from the published shared fixture by its Node owner
import type { RecordedInputIdentity } from '@app/runtime/recorded-input';
const host = (globalThis as any).__APP_HOST__;
const gates = new Set<string>(), unready = new Set<string>(), unavailable = new Set<string>(), effects: object[] = [], entered: object[] = [];
const blocked = new Map<string, { promise: Promise<void>; resolve(): void }>();
let releaseIdentity: RecordedInputIdentity | undefined, forge = false, foreign: boolean | undefined, polling = false, lastCommand = 0;
const snapshot = () => ({ page: location.pathname, gates: [...gates], effects, entered, foreign, lastCommand, blocked: [...blocked.keys()], renderTicks: 0, hostKeys: Object.keys(host ?? {}),
  values: Object.fromEntries(Object.entries(fields).map(([id, el]) => [id, el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.textContent])), active: document.activeElement?.id ?? null, hasFocus: document.hasFocus(),
  dom, sdkCancels, painted, scrollTop: scroller?.scrollTop ?? 0, pageScroll: scrollY, view: { width: innerWidth, height: innerHeight, scale: devicePixelRatio } });
const report = () => void fetch('/fixture-trace', { method: 'POST', body: JSON.stringify(snapshot()) }).catch(() => {});
const identity = (r: RecordedInputIdentity) => ({ targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch });
const synthetic = (track: RecordedInputTrack): ManagedInputKindAdapter => ({ kind: track.kind,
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
});
const sdkCancel = (reason: string) => { sdkCancels.push(reason); report(); };
// Keyboard mode binds the REAL managed keyboard adapter to the real native key/IME sink.
const adapters = (lane: NativeMouseLane, lanes: NativeKindLanes): ManagedInputKindAdapter[] => tracks.map(track => mouseMode && track.kind === 'mouse'
  ? createNativeMouseAdapter(lane, { cancel: sdkCancel }) : keyboardMode && track.kind === 'keyboard' ? createNativeKeyboardAdapter(lanes.keyboard, { cancel: sdkCancel }) : synthetic(track));
const driver = connectNativeRecordedInput(host ? {
  recordedInputListen: callback => host.recordedInputListen((text: string) => { const p = JSON.parse(text); if (p.type === 'request') lastRequest = p; callback(text); }),
  recordedInputSend(message) {
    const packet = JSON.parse(message);
    if (forge && packet.type === 'reply' && packet.ack?.role === 'consume') { forge = false; packet.ack.role = 'control'; }
    const sent = host.recordedInputSend(JSON.stringify(packet));
    if (forgeEarly && packet.type === 'mouse' && packet.slot === 'data' && lastRequest) {
      // Page-forged applied receipt before native dispatch completes: must never become credit.
      forgeEarly = false; const r = lastRequest.request;
      host.recordedInputSend(JSON.stringify({ version: 1, type: 'reply', id: lastRequest.id, ack: { targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch, role: 'consume', sequence: r.sequence, tracks: r.tracks, trackId: r.event.trackId, clipSequence: r.event.clipSequence, trackSequence: r.event.trackSequence, trackState: 'ready' } }));
    }
    return sent;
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
      if (command.type === 'forge-early') forgeEarly = true;
      if (command.type === 'prevent-down') preventDown = command.value === true;
      if (command.type === 'prevent-key') preventKey = command.value === true;
      if (command.type === 'prevent-input') preventInput = command.value === true;
      if (command.type === 'focus-field') { if (command.field === 'body') (document.activeElement as HTMLElement | null)?.blur(); else fields[command.field]?.focus(); }
      if (command.type === 'scroll-top') scrollTo(0, 0);
      if (command.type === 'reset-fields') for (const el of Object.values(fields)) { if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.value = ''; else if (el.isContentEditable) el.textContent = ''; }
      if (command.type === 'clear-dom') { dom.length = 0; sdkCancels.length = 0; }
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
