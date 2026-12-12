// Storage-to-transport bridge only. The capture-owned reader validates/parses/indexes files.
export function playbackNormalizer(api, reader, target) {
  const codecs = new api.RecordedInputCodecs(), admitted = [], unsupported = [], descriptors = new Map();
  const tracks = reader.tracks.map(track => {
    const supported = target.supported.filter(s => s.kind === track.kind && s.schema === track.schema.id);
    const required = supported.length > 0;
    if (required) {
      if (track.kind === 'mouse' && track.schema.id === 'app-mouse-v1' && track.schema.version === 1) {
        const support = supported.find(s => s.mode === 'default');
        if (!support || !support.enabled || !support.available) throw Error('Supported track mode is unavailable');
        if (track.capture.stage !== 'accepted-app-input' || track.capture.fidelity !== 'app-delivered') throw Error('Supported mouse stage is not accepted app input');
        if (target.stateRecords !== 1 || track.bounds.eventBytes > api.RECORDED_INPUT_CODECS.mouse.maxBytes) throw Error('Supported track state/budget is unavailable');
        mouseState(track.initialState);
      } else if (track.kind === 'keyboard' && track.schema.id === 'app-keyboard-v1' && track.schema.version === 1) {
        const support = supported.find(s => s.mode === 'default');
        if (!support || !support.enabled || !support.available) throw Error('Supported track mode is unavailable');
        if (track.capture.stage !== 'accepted-app-input' || track.capture.fidelity !== 'app-delivered') throw Error('Supported keyboard stage is not accepted app input');
        if (target.stateRecords !== 1 || track.bounds.eventBytes > api.RECORDED_INPUT_CODECS.keyboard.maxBytes) throw Error('Supported track state/budget is unavailable');
        keyboardState(track.initialState);
      } else {
        if (track.kind !== 'hands' || track.schema.id !== 'provider-hands-v1' || track.schema.version !== 1) throw Error('Supported track has no lossless playback normalizer');
        const support = supported.find(s => s.mode === 'raw');
        if (!support || !support.enabled || !support.available) throw Error('Supported track mode is unavailable');
        if (track.capture.stage !== 'provider-publication' || !['provider-published','legacy-v2'].includes(track.capture.fidelity)) throw Error('Supported hand processing stage is not raw provider input');
        if (target.stateRecords !== 1 || track.bounds.eventBytes > api.RECORDED_INPUT_CODECS.hands.maxBytes) throw Error('Supported track state/budget is unavailable');
      }
      admitted.push(track.trackId);
    } else unsupported.push(track.trackId);
    const mapping = track.clock.mappings.length === 1 ? track.clock.mappings[0] : null;
    const normalized = {
      trackId: track.trackId, kind: track.kind, schema: track.schema.id, mode: track.kind === 'hands' ? 'raw' : 'default',
      units: track.kind === 'hands' ? 'panel-metres' : track.units, stage: track.capture.stage,
      source: { owner: track.source.owner, id: track.source.id, epoch: track.source.sourceEpoch, trackEpoch: track.source.trackEpoch,
        ...(track.source.sessionId ? { sessionId: track.source.sessionId } : {}), ...(Object.hasOwn(track.source, 'providerVersion') ? { providerVersion: track.source.providerVersion } : {}) },
      clock: { domain: track.clock.domain, mappingOffsetMs: mapping ? mapping.offsetOriginMs - mapping.sourceOriginMs : null, uncertaintyMs: mapping?.uncertaintyMs ?? null,
        ...(required ? { mappings: track.clock.mappings } : {}) },
      ...(required ? { stateRecords: 1, fidelity: track.capture.fidelity, initialState: track.initialState } : {}),
    };
    const result = api.recordedInputTrack(normalized); descriptors.set(track.trackId, result); return result;
  });
  if (!admitted.length) throw Error('No recorded tracks are supported by the current target');
  // The actual Hands ingress is singular: multiple supported providers cannot be silently merged/dropped.
  if (target.kind === 'hands' && admitted.length !== 1) throw Error('Hands requires one representable provider track');
  const kinds = new Set(admitted.map(id => descriptors.get(id).kind)), kind = [...kinds][0];
  // No mixed-kind reconstruction/transport in this slice; one physical Desktop pointer cannot merge tracks.
  if (kinds.size !== 1) throw Error('Mixed supported input kinds are not playable yet');
  if (kind === 'mouse' && admitted.length !== 1) throw Error('Mouse requires one representable pointer track');
  if (kind === 'keyboard' && admitted.length !== 1) throw Error('Keyboard requires one representable keyboard track');
  function event(record) {
    const track = descriptors.get(record.trackId); if (!track || !admitted.includes(record.trackId)) throw Error('Unadmitted recording event');
    const d = record.data;
    let data;
    if (track.kind === 'mouse' && ['move','down','up','wheel','lost-capture'].includes(d.type)) data = mouseEvent(d);
    else if (track.kind === 'mouse' && d.type === 'checkpoint') { mouseState(d.state); data = { type: 'state', action: 'checkpoint', state: d.state }; }
    else if (track.kind === 'keyboard' && ['down','up'].includes(d.type)) data = keyboardKey(d);
    else if (track.kind === 'keyboard' && d.type === 'text') data = keyboardText(d);
    else if (track.kind === 'keyboard' && d.type === 'checkpoint') { keyboardState(d.state); data = { type: 'state', action: 'checkpoint', state: d.state }; }
    else if (d.type === 'publication') data = { type: 'hands', frame: d.sample.frame };
    else if (d.type === 'gap') data = d;
    else if (d.type === 'checkpoint') data = { type: 'state', action: 'checkpoint', state: d.state };
    else if (d.type === 'focus') data = { type: 'state', action: 'focus', focused: d.focused };
    else if (d.type === 'cancel') data = { type: 'state', action: 'cancel', reason: d.reason };
    else if (d.type === 'clock-segment') data = { type: 'state', action: 'clock-segment', mapping: d.mapping };
    else throw Error('Supported event has no lossless playback normalizer');
    const origin = record.origin === 'physical' ? 'source' : record.origin;
    if (origin !== 'source' && !(data.type === 'gap' && origin === 'boundary') && !(data.type === 'state' && (origin === 'boundary' || origin === 'cleanup' && data.action === 'cancel'))) throw Error('Recording action origin is not replayable');
    return codecs.event({ trackId: record.trackId, trackSequence: record.trackSequence, clipSequence: record.clipSequence, offsetMs: record.offsetMs,
      sourceSequence: record.sourceSequence, originalCaptureMs: record.clocks.captureMs, originalPublishMs: record.clocks.publishMs,
      arrivalMs: record.clocks.arrivalMs, uncertaintyMs: record.uncertaintyMs, origin, data }, track);
  }
  return { tracks, admitted, unsupported, kind, event };
}
// Declared mouse bridge convention (docs/recorded-input.md): storage modifier bits 1/2/4/8/16 are
// Shift/Control/Alt/Meta/CapsLock; held checkpoint labels are button:0..4. NumLock is never fabricated.
const MOUSE_HELD = ['button:0','button:1','button:2','button:3','button:4'], MOUSE_BITS = [1,4,2,8,16];
function mouseState(s) {
  if (!s.known) return;
  if (!s.held.every(h => MOUSE_HELD.includes(h)) || s.composition !== null || s.capture !== null && !s.held.length) throw Error('Mouse checkpoint state is not representable');
}
function mouseEvent(d) {
  const wheel = d.wheel ?? { x: 0, y: 0, z: 0, unit: 'pixel' };
  if (d.pointerId !== 1) throw Error('Mouse pointer identity is not representable');
  if (d.type === 'wheel' && wheel.unit !== 'pixel') throw Error('Mouse wheel unit is not representable');
  if (wheel.z !== 0) throw Error('Mouse wheel Z is not representable');
  // The five-button/fractional-wheel route (DevTools) has no CapsLock modifier: refuse rather than drop it.
  if (d.modifiers & 16 && (d.buttons & 24 || d.button >= 3 || d.type === 'wheel' && (!Number.isInteger(wheel.x) || !Number.isInteger(wheel.y)))) throw Error('Mouse CapsLock is not representable with back/forward or a fractional wheel');
  if (['down','up'].includes(d.type) && (d.button < 0 || !(d.buttons & MOUSE_BITS[d.button]) !== (d.type === 'up'))) throw Error('Mouse button snapshot is not representable');
  return { type: 'pointer', action: d.type, pointerId: d.pointerId, button: d.button, buttons: d.buttons,
    modifiers: { shift: !!(d.modifiers & 1), ctrl: !!(d.modifiers & 2), alt: !!(d.modifiers & 4), meta: !!(d.modifiers & 8), capsLock: !!(d.modifiers & 16), numLock: false },
    x: d.x, y: d.y, width: d.viewport.width, height: d.viewport.height, scale: d.viewport.scale, mapping: `app-surface/${d.viewport.generation}`, mode: d.mode,
    wheelX: wheel.x, wheelY: wheel.y, wheelZ: wheel.z, wheelUnit: wheel.unit, captureGeneration: 0 };
}
// Declared keyboard bridge convention (docs/recorded-input.md): held checkpoint labels are key:<code>, modifier bits as for
// mouse, capture null, composition provisional text or null. Key `layout` stays in the immutable file as provenance.
// The admitted US physical codes equal the runtime's RECORDED_KEYBOARD_CODES (a test pins them) and the native table.
const range = (prefix, items) => [...items].map(i => `${prefix}${i}`);
export const KEYBOARD_CODES = Object.freeze([
  ...range('Key', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'), ...range('Digit', '0123456789'), ...range('F', Array.from({ length: 24 }, (_, i) => i + 1)),
  'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Backquote', 'Comma', 'Period', 'Slash', 'IntlBackslash',
  'Backspace', 'Tab', 'Enter', 'Escape', 'Space', 'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock', 'ContextMenu',
  ...range('Numpad', '0123456789'), 'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadDecimal', 'NumpadEnter',
]);
const KEY_CODES = new Set(KEYBOARD_CODES);
function keyboardState(s) {
  if (!s.known) return;
  if (s.held.length > 256 || !s.held.every(h => h.startsWith('key:') && KEY_CODES.has(h.slice(4))) || s.capture !== null) throw Error('Keyboard checkpoint state is not representable');
}
const modifiers = bits => ({ shift: !!(bits & 1), ctrl: !!(bits & 2), alt: !!(bits & 4), meta: !!(bits & 8), capsLock: !!(bits & 16), numLock: false });
function keyboardKey(d) {
  if (!KEY_CODES.has(d.code)) throw Error('Keyboard code is not representable');
  const m = modifiers(d.modifiers);
  // Replay never reads or writes the OS clipboard: clipboard shortcuts are refused, not reproduced. Ctrl+Alt is AltGr
  // (ordinary typing such as Polish c-acute), never a clipboard shortcut.
  if (d.type === 'down' && ((m.ctrl && !m.alt || m.meta) && ['KeyC','KeyV','KeyX'].includes(d.code) || d.code === 'Insert' && (m.shift || m.ctrl) || d.code === 'Delete' && m.shift)) throw Error('Keyboard clipboard shortcut is not replayable');
  return { type: 'key', action: d.type, code: d.code, key: d.key, location: d.location, repeat: d.repeat, modifiers: m, transactionId: null, route: 'key' };
}
const loneSurrogate = text => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text);
function keyboardText(d) {
  const composition = d.inputType.startsWith('composition') || ['insertCompositionText','deleteCompositionText'].includes(d.inputType) || d.isComposing;
  const route = d.route === 'native-default' ? 'key' : 'text';
  // Paste, drop and replacement edits (and any other keyless edit) are refused in this slice.
  if (!composition && route === 'text' && d.inputType !== 'insertText') throw Error('Keyboard text edit is not replayable');
  // In the composition family only compositionstart starts a transaction: a seek into an open composition can then
  // never open its later records as a new deliverable transaction.
  const phase = d.phase === 'intent' ? (composition ? 'update' : 'start') : d.phase === 'composition' ? (d.inputType === 'compositionstart' ? 'start' : 'update') : d.phase === 'character' ? 'update' : d.phase;
  if (!composition && route === 'key' && phase === 'start' && d.inputType === 'insertText'
    && (d.text.length === 0 || d.text.length > 32 || /[\u0000-\u001f\u007f-\u009f]/.test(d.text) || loneSurrogate(d.text))) throw Error('Keyboard character text is not representable');
  if (loneSurrogate(d.text)) throw Error('Keyboard text is not representable');
  // The same whole-clip refusals as the runtime: a delivered commit needs text (no refusal can first appear after the gate).
  if (d.text.length === 0 && phase === 'commit' && (composition ? d.inputType === 'compositionend' : route === 'text' && d.inputType === 'insertText')
    || d.text.length === 0 && !composition && route === 'text' && phase === 'start') throw Error('Keyboard text is not representable');
  return { type: 'text', phase, transactionId: d.transactionSequence, text: d.text, inputType: d.inputType, compositionId: composition ? `ime-${d.transactionSequence}` : null, route };
}
