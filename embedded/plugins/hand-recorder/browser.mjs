// All core access is supplied by the published version-one browser host.
export const version = 1;
const time = value => { const seconds = Math.max(0, Math.floor(value || 0)); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; };
const dot = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="4" fill="currentColor"/></svg>';
export function mount(host) {
  const tab = host.consoleTabs.register({ id: 'recordings', label: 'Recordings' });
  const doc = tab.body.ownerDocument;
  tab.body.classList.add('hand-recorder-library');
  const remove = doc.createElement('button'); remove.type = 'button'; remove.className = 'xrb-icon-button'; remove.setAttribute('aria-label', 'Delete selected recording'); remove.dataset.tooltip = 'Delete'; remove.innerHTML = host.ui.iconSvg('trash'); tab.toolbar.append(remove);
  const transport = doc.createElement('template');
  transport.innerHTML = '<button type="button" class="small recorder-play" data-no-tooltip disabled>▶ Play</button><button type="button" class="small recorder-stop" data-no-tooltip disabled>■ Stop</button><div class="recorder-track"><div class="recorder-fill"></div><input class="xrb-range recorder-position" type="range" min="0" max="1" step="0.01" value="0" aria-label="Position"><input class="recorder-handle recorder-in" type="range" min="0" max="1" step="0.01" value="0" aria-label="In point"><input class="recorder-handle recorder-out" type="range" min="0" max="1" step="0.01" value="0" aria-label="Out point"><span class="recorder-in-label">In</span><span class="recorder-out-label">Out</span></div><output class="recorder-time">– / –</output>';
  const transportNodes = [...transport.content.childNodes];
  const position = transport.content.querySelector('.recorder-position'), rangeIn = transport.content.querySelector('.recorder-in'), rangeOut = transport.content.querySelector('.recorder-out'), readout = transport.content.querySelector('.recorder-time');
  const inLabel = transport.content.querySelector('.recorder-in-label'), outLabel = transport.content.querySelector('.recorder-out-label'), fill = transport.content.querySelector('.recorder-fill');
  const list = doc.createElement('div'); list.className = 'list'; tab.body.append(list);
  let state = null, selected = null, at = 0, signature = '', editing = false, disposed = false, polling = false, mutation = false, readGeneration = 0, pendingRead = null;
  let rangeDraft = null, lastSaveSerial = 0, lastCaptureError = '';
  const headers=new Set();
  const report = error => {
    if (disposed || host.signal.aborted || host.session?.closed || host.session?.isUnavailable?.(error)) return;
    host.ui.notify({ id: 'hand-recorder-error', title: 'Input recorder', message: error.message, tone: 'err' });
  };
  const chosen = () => state?.entries.find(e => e.id === selected) ?? null;
  async function change(action, body) {
    if (mutation || disposed || host.session?.closed) return;
    mutation = true; readGeneration++; renderControls();renderHeaders();
    try { await host.request(action, { method: 'POST', body }); signature = ''; if (pendingRead) await pendingRead.catch(() => {}); await refresh(true); }
    catch (error) { if (!disposed) report(error); }
    finally { mutation = false; if (!disposed) {renderControls();renderHeaders();} }
  }
  function select(id) {
    if (editing) return;
    if (selected !== id) rangeDraft = null;
    selected = id; at = chosen()?.in ?? 0;
    for (const row of list.children) { const active = row.dataset.id === id; row.dataset.selected = String(active); row.querySelector('.recorder-name')?.setAttribute('aria-pressed', String(active)); }
    renderControls();
  }
  function rename(entry, element) {
    if (editing || mutation) return;
    selected = entry.id; editing = true;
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
      const button = doc.createElement('button'); button.type = 'button'; button.className = 'recorder-name'; button.textContent = entry.name; button.title = entry.name; button.setAttribute('aria-pressed', String(entry.id === selected));
      const detail = doc.createElement('span'); detail.className = 'detail'; detail.textContent = `${time(entry.in)} – ${time(entry.out)} of ${time(entry.duration)}`;
      title.append(button); main.append(title, detail); row.append(stripe, main); list.append(row);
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
        action.onclick = () => { close(); rename(entry, title); }; action.focus();
      };
      button.oncontextmenu = openRename;
      button.onkeydown = event => { if (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') openRename(event); };
    }
  }
  function renderControls() {
    const live=state?.capture?.busy&&['recording','saving'].includes(state.capture.phase)?state.capture.take:null;
    const hasItems = !!state?.entries.length||!!live;
    tab.strip.dataset.recording=String(!!live);
    tab.strip.classList.toggle('hand-recorder-transport', hasItems);
    if (hasItems && !tab.strip.firstChild) tab.strip.append(...transportNodes);
    if (!hasItems && tab.strip.firstChild) tab.strip.replaceChildren();
    const entry = rangeDraft?.id === selected ? rangeDraft : chosen();
    if(live){
      remove.disabled=true;rangeIn.hidden=rangeOut.hidden=inLabel.hidden=outLabel.hidden=true;
      for(const input of [position,rangeIn,rangeOut])input.disabled=true;
      position.max=String(live.maxMs/1000);position.value=String(live.elapsedMs/1000);
      fill.hidden=false;fill.style.left='0%';fill.style.width=`${100*live.elapsedMs/live.maxMs}%`;
      readout.textContent=`${time(live.elapsedMs/1000)} / ${time(live.maxMs/1000)}`;return;
    }
    rangeIn.hidden=rangeOut.hidden=false;
    remove.disabled = !entry || mutation || !!rangeDraft;
    for (const input of [position, rangeIn, rangeOut]) { input.max = String(entry?.duration ?? 1); input.disabled = !entry || mutation; }
    inLabel.hidden = outLabel.hidden = !entry; fill.hidden = !entry;
    at = entry ? Math.min(entry.out, Math.max(entry.in, at)) : 0; position.value = String(at); rangeIn.value = String(entry?.in ?? 0); rangeOut.value = String(entry?.out ?? 0);
    const duration = entry?.duration || 1; fill.style.left = `${100 * (entry?.in ?? 0) / duration}%`; fill.style.width = `${100 * ((entry?.out ?? 0) - (entry?.in ?? 0)) / duration}%`;
    inLabel.style.left = `${100 * (entry?.in ?? 0) / duration}%`; outLabel.style.left = `${100 * (entry?.out ?? 0) / duration}%`;
    readout.textContent = entry ? `${time(at)} / ${time(entry.duration)}` : '– / –';
  }
  remove.onclick = async () => {
    const entry = chosen(); if (!entry || mutation) return;
    if (await host.ui.confirm({ title: 'Delete recording?', message: entry.name, ok: 'Delete', cancel: 'Cancel', danger: true })) {
      if (disposed || selected !== entry.id) return;
      await change('delete', { id: entry.id, revision: entry.revision });
    }
  };
  position.oninput = () => { at = Number(position.value); renderControls(); };
  const commitRange = draft => {
    if (!draft || disposed || draft.id !== selected) return;
    rangeDraft = null;
    if (draft.in === draft.originalIn && draft.out === draft.originalOut) { renderControls(); return; }
    void change('range', { id: draft.id, revision: draft.revision, in: draft.in, out: draft.out });
  };
  for (const [input, side] of [[rangeIn, 'in'], [rangeOut, 'out']]) {
    const begin = pointerId => {
      const entry = chosen(); if (!entry || mutation) return null;
      return rangeDraft ??= { ...entry, originalIn: entry.in, originalOut: entry.out, pointerId, side };
    };
    input.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      if (rangeDraft && rangeDraft.pointerId !== event.pointerId) { event.preventDefault(); event.stopImmediatePropagation(); return; }
      begin(event.pointerId);
    }, { capture: true });
    input.oninput = () => {
      const draft = begin(null); if (!draft || draft.side !== side) return;
      draft[side] = Number(input.value); renderControls();
    };
    input.onchange = () => {
      const draft = begin(null); if (!draft || draft.side !== side) return;
      draft[side] = Number(input.value); commitRange(draft);
    };
  }
  // The shared pointer adapter emits change during pointerup. Reconcile only after it has finished.
  for (const type of ['pointerup', 'pointercancel']) doc.addEventListener(type, event => {
    const draft = rangeDraft;
    if (!draft || draft.pointerId !== event.pointerId) return;
    queueMicrotask(() => {
      if (disposed || rangeDraft !== draft) return;
      if (type === 'pointercancel') { rangeDraft = null; renderControls(); }
      else commitRange(draft);
    });
  }, { capture: true, signal: host.signal });
  function renderHeaders(){
    for(const h of headers){
      if(h.signal?.aborted)continue;
      const capture=state?.capture,own=capture?.busy&&capture.take?.headerId===h.target?.id;
      const source=capture?.targets.find(t=>t.headerId===h.target?.id);
      h.button.disabled=mutation||!h.target?.active||!(own?capture.phase==='recording':source?.eligible);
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
      rangeDraft=null;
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
      state = next;
      if(next.capture?.saveSerial>lastSaveSerial&&next.entries.some(e=>e.id===next.capture.latestSavedId)&&!editing){
        lastSaveSerial=next.capture.saveSerial;selected=next.capture.latestSavedId;rangeDraft=null;at=chosen()?.in??0;
        if(next.capture.latestSavedPartialReason)host.ui.notify({id:'hand-recorder-prefix',title:'Input recorder',message:next.capture.latestSavedPartialReason.endsWith('-prefix')?'Saved the known input prefix; the native stop boundary is unverified.':'Saved a partial input clip; some input was unavailable.',tone:'warn'});
      }
      if(next.capture?.error&&next.capture.error!==lastCaptureError)report(new Error(next.capture.error));
      lastCaptureError=next.capture?.error??'';
      if (selected && !chosen()) { selected = null; rangeDraft = null; }
      renderList(); renderControls();renderHeaders();
    } catch (error) { if (!disposed && generation === readGeneration) throw error; }
    finally { polling = false; pendingRead = null; }
    })();
    return pendingRead;
  }
  renderList(); renderControls();
  const stopPoll = host.session.poll(refresh, { interval: 750, onError: report });
  return () => { disposed = true; stopPoll(); stopRun(); tab.dispose(); };
}
