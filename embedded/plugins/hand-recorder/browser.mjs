// All core access is supplied by the published version-one browser host.
export const version = 1;
const time = value => { const seconds = Math.max(0, Math.floor(value || 0)); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; };
const dot = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="4" fill="currentColor"/></svg>';
export function mount(host) {
  const tab = host.consoleTabs.register({ id: 'recordings', label: 'Recordings' });
  const doc = tab.body.ownerDocument;
  tab.body.classList.add('hand-recorder-library');
  const header = tab.center;
  const transport = doc.createElement('template');
  transport.innerHTML = `<div class="xrb-run-control recorder-buttons" role="group" aria-label="Playback">
      <button type="button" class="xrb-run-button recorder-play" aria-label="Play" data-tooltip="Play" disabled>${host.ui.iconSvg('play')}</button>
      <button type="button" class="xrb-run-button recorder-stop" aria-label="Stop" data-tooltip="Stop" disabled>${host.ui.iconSvg('stop')}</button>
    </div>
    <div class="recorder-track">
      <input class="xrb-range recorder-position" type="range" min="0" max="1" step="0.01" value="0" aria-label="Position">
      <input class="recorder-handle recorder-in" type="range" min="0" max="1" step="0.01" value="0" aria-label="In point">
      <input class="recorder-handle recorder-out" type="range" min="0" max="1" step="0.01" value="0" aria-label="Out point">
      <span class="recorder-marker recorder-in-marker" aria-hidden="true"><span class="recorder-marker-label">In</span></span>
      <span class="recorder-marker recorder-out-marker" aria-hidden="true"><span class="recorder-marker-label">Out</span></span>
    </div><output class="recorder-time">– / –</output>`;
  const transportNodes = [...transport.content.childNodes];
  const position = transport.content.querySelector('.recorder-position'), rangeIn = transport.content.querySelector('.recorder-in'), rangeOut = transport.content.querySelector('.recorder-out'), readout = transport.content.querySelector('.recorder-time');
  const track = transport.content.querySelector('.recorder-track');
  const inMarker = track.querySelector('.recorder-in-marker'), outMarker = track.querySelector('.recorder-out-marker');
  const play = transport.content.querySelector('.recorder-play'), stop = transport.content.querySelector('.recorder-stop');
  const list = doc.createElement('div'); list.className = 'list'; tab.body.append(list);
  let state = null, selected = null, at = 0, signature = '', editing = false, disposed = false, polling = false, mutation = false, readGeneration = 0, pendingRead = null;
  let lastSaveSerial = 0, lastCaptureError = '';
  const headers = new Set();
  let rangeDraft = null, positionDraft = null, playback = null, backendRevision = -1;
  let pendingSelection = null, selecting = false, selectionPromise = null, selectionSerial = 0, commandSerial = 0, operating = 0;
  function acceptPlayback(next) {
    next = next?.playback ?? next;
    if (!next || !Number.isSafeInteger(next.revision) || next.revision < backendRevision) return;
    playback = next; backendRevision = next.revision;
    if (!rangeDraft && !positionDraft && selected === next.selected?.id) at = next.positionMs / 1000;
  }
  function selectBackend() {
    if (selecting || !pendingSelection || disposed || host.session?.closed) return selectionPromise;
    const wanted = pendingSelection; selecting = true;
    selectionPromise = (async () => {
      try {
        const next = await host.request('select', { method: 'POST', body: { id: wanted.id, revision: wanted.revision } });
        if (!disposed && pendingSelection === wanted) { pendingSelection = null; acceptPlayback(next); }
      } catch (error) {
        if (!disposed && pendingSelection === wanted && !/Waiting for live input resynchronization/.test(error.message)) { pendingSelection = null; report(error); }
      } finally {
        selecting = false; if (!disposed) { renderControls(); if (pendingSelection && pendingSelection !== wanted) void selectBackend(); }
      }
    })();
    return selectionPromise;
  }
  async function operate(action, fields = {}, captured = null) {
    const entry = captured ?? chosen(); if (action !== 'stop' && (!entry || entry.id !== selected || pendingSelection)) return;
    const serial = ++commandSerial, selection = selected; operating++; readGeneration++; renderControls();
    try {
      const next = await host.request(action, { method: 'POST', body: action === 'stop' ? {} : { id: entry.id, revision: entry.revision, ...fields } });
      if (!disposed && serial === commandSerial && selection === selected) acceptPlayback(next);
      if (pendingRead) await pendingRead.catch(() => {}); await refresh(true);
    } catch (error) {
      if (!disposed && serial === commandSerial && selection === selected) { if (action === 'seek') acceptPlayback(playback); report(error); }
    } finally { operating--; if (!disposed) renderControls(); }
  }
  const report = error => {
    if (disposed || host.signal.aborted || host.session?.closed || host.session?.isUnavailable?.(error)) return;
    host.ui.notify({ id: 'hand-recorder-error', title: 'Input recorder', message: error.message, tone: 'err' });
  };
  const chosen = () => state?.entries.find(e => e.id === selected) ?? null;
  async function change(action, body) {
    if (mutation || disposed || host.session?.closed) return;
    mutation = true; readGeneration++; renderControls(); renderHeaders();
    try {
      while (selecting && selectionPromise) await selectionPromise;
      const result = await host.request(action, { method: 'POST', body }); acceptPlayback(result);
      if (pendingSelection?.id === result.id && result.revision) pendingSelection = { id: result.id, revision: result.revision, serial: ++selectionSerial };
      signature = ''; if (pendingRead) await pendingRead.catch(() => {}); await refresh(true);
    }
    catch (error) { if (!disposed) report(error); }
    finally { mutation = false; if (!disposed) {renderControls();renderHeaders();} }
  }
  function select(id) {
    if (editing) return;
    if (selected !== id) { if (rangeDraft) rangeDraft.cancelled = true; if (positionDraft) positionDraft.cancelled = true; }
    const changed = selected !== id; selected = id; if (changed) at = chosen()?.in ?? 0; else acceptPlayback(playback); readGeneration++;
    if (state?.playback && (playback?.selected?.id !== id || playback?.selected?.revision !== chosen()?.revision)) {
      const entry = chosen(); if (entry) { pendingSelection = { id, revision: entry.revision, serial: ++selectionSerial }; void selectBackend(); }
    }
    for (const row of list.children) { const active = row.dataset.id === id; row.dataset.selected = String(active); row.querySelector('.recorder-name')?.setAttribute('aria-pressed', String(active)); }
    renderControls();
  }
  function rename(entry, element) {
    if (editing || mutation) return;
    select(entry.id); editing = true;
    let editor;
    const finish = (save, name) => {
      editor?.dispose(); editing = false; signature = ''; renderList(); renderControls();
      if (save && name && name !== entry.name) void change('rename', { id: entry.id, revision: entry.revision, name });
    };
    editor = host.ui.mountNameEditor(element, { value: entry.name, label: 'Recording name', alignText: true, onCommit: name => finish(true, name), onCancel: () => finish(false) });
  }
  function renderList() {
    if (editing || disposed) return;
    const entries = state?.entries ?? [], next = JSON.stringify(entries);
    if (next === signature) return;
    signature = next; list.replaceChildren();
    if (!entries.length) { const empty = doc.createElement('div'); empty.className = 'empty-note'; empty.textContent = 'No recordings yet.'; list.append(empty); return; }
    for (const entry of entries) {
      const row = doc.createElement('div'); row.className = 'item tone-neutral recorder-row'; row.dataset.id = entry.id; row.dataset.selected = String(entry.id === selected);
      const stripe = doc.createElement('span'); stripe.className = 'stripe';
      const main = doc.createElement('span'); main.className = 'main';
      const title = doc.createElement('span'); title.className = 'title';
      const slot = doc.createElement('span'); slot.className = 'recorder-name-slot';
      const button = doc.createElement('button'); button.type = 'button'; button.className = 'recorder-name';
      // Chrome draws no ellipsis on a button's own text, so a long name is cut inside a span of its own.
      const label = doc.createElement('span'); label.className = 'recorder-name-text'; label.textContent = entry.name; button.append(label); button.setAttribute('aria-pressed', String(entry.id === selected));
      const detail = doc.createElement('span'); detail.className = 'recorder-detail'; detail.textContent = ` · ${time(entry.in)} – ${time(entry.out)} of ${time(entry.duration)}${entry.kinds?.length ? ' · ' + entry.kinds.map(k => ({ mouse: 'Mouse', hands: 'Hands', keyboard: 'Keyboard' })[k]).join(' · ') : ''}`;
      const aside = doc.createElement('span'); aside.className = 'aside';
      const actions = doc.createElement('span'); actions.className = 'value recorder-actions';
      const rowButton = (name, icon, label, run) => {
        const element = doc.createElement('button'); element.type = 'button'; element.className = `xrb-icon-button recorder-${name}`; element.innerHTML = host.ui.iconSvg(icon);
        element.setAttribute('aria-label', `${label} ${entry.name}`); element.dataset.tooltip = label;
        // The row selects on click; its buttons act on their own row without selecting it first.
        element.onclick = event => { event.stopPropagation(); run(); };
        return element;
      };
      actions.append(rowButton('rename', 'pencil', 'Rename', () => rename(entry, slot)), rowButton('delete', 'trash', 'Delete', () => void removeEntry(entry)));
      slot.append(button); title.append(slot, detail); main.append(title); aside.append(actions); row.append(stripe, main, aside); list.append(row);
      row.onclick = () => select(entry.id);
      const openRename = event => {
        event.preventDefault(); event.stopPropagation(); select(entry.id);
        const menu = doc.createElement('div'); menu.className = 'menu recorder-menu'; menu.setAttribute('role', 'menu');
        const action = doc.createElement('button'); action.type = 'button'; action.setAttribute('role', 'menuitem'); action.textContent = 'Rename'; menu.append(action); doc.body.append(menu);
        const rect = button.getBoundingClientRect(); menu.style.left = `${Math.max(8, Math.min(event.clientX || rect.left, doc.defaultView.innerWidth - 170))}px`; menu.style.top = `${Math.max(8, Math.min(event.clientY || rect.bottom, doc.defaultView.innerHeight - 60))}px`;
        const close = () => { menu.remove(); doc.removeEventListener('pointerdown', outside); doc.removeEventListener('keydown', key); host.signal.removeEventListener('abort', close); };
        const outside = e => { if (!menu.contains(e.target)) close(); };
        const key = e => { if (e.key === 'Escape') { close(); button.focus(); } };
        doc.addEventListener('pointerdown', outside); doc.addEventListener('keydown', key); host.signal.addEventListener('abort', close, { once: true });
        action.onclick = () => { close(); rename(entry, slot); }; action.focus();
      };
      button.oncontextmenu = openRename;
      button.onkeydown = event => { if (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') openRename(event); };
    }
  }
  const liveTake = () => state?.capture?.busy && ['recording','saving'].includes(state.capture.phase) ? state.capture.take : null;
  const synchronizing = () => !!pendingSelection || !!playback && playback.selected?.id !== selected;
  // A held position or trim draft commits through change(), which a delete in flight would refuse, so drafts block every delete.
  const deleteBlocked = id => !!liveTake() || mutation || !!rangeDraft || !!positionDraft || id === selected && synchronizing() || !!playback?.busy && playback.selected?.id === id;
  function renderControls() {
    const live = liveTake();
    const hasItems = !!state?.entries.length||!!live;
    header.dataset.recording=String(!!live);
    header.classList.toggle('hand-recorder-transport', hasItems);
    if (hasItems && !header.firstChild) header.append(...transportNodes);
    if (!hasItems && header.firstChild) header.replaceChildren();
    for (const button of list.querySelectorAll('.recorder-delete')) button.disabled = deleteBlocked(button.closest('.recorder-row').dataset.id);
    position.toggleAttribute('data-xrb-range-fill', !!live);
    position.style.setProperty('--range-progress', live ? `${100 * live.elapsedMs / live.maxMs}%` : '0%');
    if (live) {
      play.disabled = stop.disabled = true;
      rangeIn.hidden = rangeOut.hidden = inMarker.hidden = outMarker.hidden = true;
      for (const input of [position, rangeIn, rangeOut]) input.disabled = true;
      position.max = String(live.maxMs / 1000); position.value = String(live.elapsedMs / 1000);
      readout.textContent = `${time(live.elapsedMs / 1000)} / ${time(live.maxMs / 1000)}`; return;
    }
    rangeIn.hidden = rangeOut.hidden = false;
    const entry = rangeDraft?.id === selected && !rangeDraft.cancelled ? rangeDraft : chosen();
    const pending = synchronizing();
    const cleanup = playback?.busy && ['releasing','awaiting-live-resync','failed'].includes(playback.phase);
    for (const input of [position, rangeIn, rangeOut]) { input.max = String(entry?.duration ?? 1); input.disabled = !entry || mutation || pending || cleanup; }
    play.disabled = !entry || !state?.playbackAvailable || pending || mutation || !!operating || !!playback?.busy;
    stop.disabled = !(playback?.busy || operating);
    inMarker.hidden = outMarker.hidden = !entry;
    at = entry ? Math.min(entry.out, Math.max(entry.in, at)) : 0; position.value = String(at); rangeIn.value = String(entry?.in ?? 0); rangeOut.value = String(entry?.out ?? 0);
    const duration = entry?.duration || 1;
    inMarker.style.setProperty('--at', String((entry?.in ?? 0) / duration));
    outMarker.style.setProperty('--at', String((entry?.out ?? 0) / duration));
    stackLabels();
    readout.textContent = entry ? `${time(at)} / ${time(entry.duration)}` : '– / –';
  }
  function stackLabels() {
    const span = Number(outMarker.style.getPropertyValue('--at')) - Number(inMarker.style.getPropertyValue('--at'));
    track.toggleAttribute('data-stack-labels', span * (track.clientWidth - 16) < 32);
  }
  const trackSize = new doc.defaultView.ResizeObserver(stackLabels);
  trackSize.observe(track);
  async function removeEntry(entry) {
    if (disposed || deleteBlocked(entry.id)) return;
    if (await host.ui.confirm({ title: 'Delete recording?', message: entry.name, ok: 'Delete', cancel: 'Cancel', danger: true })) {
      // The confirmation is open long enough for playback, capture or another client to reach this take.
      if (disposed || deleteBlocked(entry.id) || !state?.entries.some(e => e.id === entry.id)) return;
      await change('delete', { id: entry.id, revision: entry.revision });
    }
  }
  play.onclick = () => void operate('play'); stop.onclick = () => void operate('stop');
  const beginPosition = pointerId => {
    const entry = chosen(); if (!entry || position.disabled || rangeDraft || positionDraft?.cancelled) return null;
    if (positionDraft) return pointerId === null || positionDraft.pointerId === pointerId ? positionDraft : null;
    return positionDraft = { ...entry, pointerId, originalPosition: at, value: at };
  };
  const commitPosition = draft => {
    if (!draft) return; positionDraft = null;
    if (draft.cancelled || draft.id !== selected) { acceptPlayback(playback); renderControls(); return; }
    const value = Math.max(draft.in, Math.min(draft.out, draft.value));
    // Keep the thumb at the committed draft while the backend acknowledges it, so the next native key starts there.
    at = value;
    if (value !== draft.originalPosition && state?.playback) void operate('seek', { positionMs: value * 1000 }, draft);
    else renderControls();
  };
  position.addEventListener('pointerdown', event => { if (event.button === 0 && !beginPosition(event.pointerId)) event.preventDefault(); }, { capture: true });
  position.oninput = () => { const draft = beginPosition(null); if (!draft) return; draft.value = at = Number(position.value); renderControls(); };
  position.onchange = () => { if (positionDraft?.cancelled) { commitPosition(positionDraft); return; } const draft = beginPosition(null); if (draft) { draft.value = Number(position.value); commitPosition(draft); } };
  const commitRange = draft => {
    if (!draft || disposed) return;
    rangeDraft = null;
    if (draft.cancelled || draft.id !== selected) { acceptPlayback(playback); renderControls(); return; }
    if (draft.in === draft.originalIn && draft.out === draft.originalOut) { renderControls(); return; }
    void change('range', { id: draft.id, revision: draft.revision, in: draft.in, out: draft.out });
  };
  for (const [input, marker, side] of [[rangeIn, inMarker, 'in'], [rangeOut, outMarker, 'out']]) {
    const begin = pointerId => {
      const entry = chosen(); if (!entry || input.disabled || positionDraft || rangeDraft?.cancelled) return null;
      if (rangeDraft) return rangeDraft.side === side && rangeDraft.pointerId === pointerId ? rangeDraft : null;
      return rangeDraft = { ...entry, originalIn: entry.in, originalOut: entry.out, pointerId, side };
    };
    const move = (draft, value) => {
      if (value >= 0 && value <= draft.duration && (side === 'in' ? value < draft.out : value > draft.in)) draft[side] = value;
      renderControls();
    };
    marker.onpointerdown = event => {
      if (event.button !== 0 || rangeDraft) return;
      const draft = begin(event.pointerId); if (!draft) return;
      draft.startX = event.clientX;
      input.focus({ preventScroll: true }); marker.setPointerCapture(event.pointerId); event.preventDefault();
    };
    marker.onpointermove = event => {
      const draft = rangeDraft;
      if (draft?.pointerId !== event.pointerId || draft.side !== side || draft.cancelled) return;
      const fraction = (event.clientX - draft.startX) / Math.max(1, track.clientWidth - 16);
      const raw = (side === 'in' ? draft.originalIn : draft.originalOut) + fraction * draft.duration;
      move(draft, Math.max(0, Math.min(draft.duration, Math.round(raw * 100) / 100)));
    };
    marker.onpointerup = event => { if (rangeDraft?.pointerId === event.pointerId && rangeDraft.side === side) commitRange(rangeDraft); };
    marker.onlostpointercapture = event => {
      if (rangeDraft?.pointerId === event.pointerId && rangeDraft.side === side) {
        rangeDraft = null; acceptPlayback(playback); renderControls();
      }
    };
    input.oninput = () => { const draft = begin(null); if (draft) move(draft, Number(input.value)); };
    input.onchange = () => {
      const draft = rangeDraft?.cancelled && rangeDraft.pointerId === null ? rangeDraft : begin(null);
      if (draft) { move(draft, Number(input.value)); commitRange(draft); }
    };
  }
  // The native position input may emit change during pointerup before this fallback runs.
  for (const type of ['pointerup', 'pointercancel']) doc.addEventListener(type, event => {
    const positionEdit = positionDraft;
    if (positionEdit?.pointerId === event.pointerId) queueMicrotask(() => {
      if (disposed || positionDraft !== positionEdit) return;
      if (type === 'pointercancel') { positionDraft = null; acceptPlayback(playback); renderControls(); } else commitPosition(positionEdit);
    });
  }, { capture: true, signal: host.signal });
  function renderHeaders(){
    for(const h of headers){
      if(h.signal?.aborted)continue;
      const capture=state?.capture,own=capture?.busy&&capture.take?.headerId===h.target?.id;
      const source=capture?.targets.find(t=>t.headerId===h.target?.id);
      h.button.disabled=mutation||!!operating||!!playback?.busy||!h.target?.active||!(own?capture.phase==='recording':source?.eligible);
      h.button.setAttribute('aria-pressed',String(!!own&&capture.phase==='recording'));
      h.setStatus?.(own&&capture.phase==='recording'?{text:'Recording',tone:'recording'}:own&&capture.phase==='saving'?{text:'Saving'}:null);
    }
  }
  const stopRun = host.runControls.register(({ element,target,signal,setStatus }) => {
    const button = doc.createElement('button'); button.type = 'button'; button.className = 'xrb-run-button recorder-record'; button.innerHTML = dot; button.disabled = true;
    button.setAttribute('aria-label', 'Record'); button.setAttribute('aria-pressed', 'false'); button.dataset.tooltip = 'Record'; element.append(button);
    const h={button,target,signal,setStatus};headers.add(h);renderHeaders();
    const click=async()=>{
      if(disposed||signal?.aborted||button.disabled||mutation)return;
      const capture=state?.capture,own=capture?.busy&&capture.take?.headerId===target.id;
      rangeDraft=positionDraft=null;
      if(own){state.capture={...capture,phase:'saving'};renderControls();renderHeaders();await change('capture-stop',{takeId:capture.take.id});}
      else{
        const source=capture?.targets.find(t=>t.headerId===target.id);if(!source?.eligible)return;
        await change('capture-start',{commandId:doc.defaultView.crypto.randomUUID(),headerId:target.id,targetEpoch:source.targetEpoch});
      }
    };
    button.addEventListener('click',click);
    return () => {headers.delete(h);button.removeEventListener('click',click);button.remove();};
  });
  function refresh(force = false) {
    if (disposed || host.session?.closed || mutation && !force) return Promise.resolve();
    if (polling) return pendingRead;
    const generation = readGeneration;
    polling = true;
    pendingRead = (async () => { try {
      const next = await host.request('state');
      if (disposed || generation !== readGeneration) return;
      if (next.playback && next.playback.revision < backendRevision) return;
      state = next; acceptPlayback(next.playback);
      if (selected && !chosen()) { selected = null; rangeDraft = positionDraft = null; pendingSelection = null; selectionSerial++; }
      if (!selected && playback?.selected && next.entries.some(e => e.id === playback.selected.id)) { selected = playback.selected.id; acceptPlayback(playback); }
      if (pendingSelection && !selecting && !playback?.busy) void selectBackend();
      if(next.capture?.saveSerial>lastSaveSerial&&next.entries.some(e=>e.id===next.capture.latestSavedId)&&!editing){
        lastSaveSerial=next.capture.saveSerial;rangeDraft=null;select(next.capture.latestSavedId);
        if(next.capture.latestSavedPartialReason)host.ui.notify({id:'hand-recorder-prefix',title:'Input recorder',message:next.capture.latestSavedPartialReason.endsWith('-prefix')?'Saved the known input prefix; the native stop boundary is unverified.':'Saved a partial input clip; some input was unavailable.',tone:'warn'});
      }
      if(next.capture?.error&&next.capture.error!==lastCaptureError)report(new Error(next.capture.error));
      lastCaptureError=next.capture?.error??'';
      renderList(); renderControls();renderHeaders();
    } catch (error) { if (!disposed && generation === readGeneration) throw error; }
    finally { polling = false; pendingRead = null; }
    })();
    return pendingRead;
  }
  renderList(); renderControls();
  const stopPoll = host.session.poll(refresh, { interval: 750, onError: report });
  return () => { disposed = true; trackSize.disconnect(); stopPoll(); stopRun(); tab.dispose(); };
}
