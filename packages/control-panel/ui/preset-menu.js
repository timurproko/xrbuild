import { iconSvg, positionFloating } from './design-system.js';
import { mountNameEditor } from './name-editor.js';

const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Shared preset UI. Persistence, revisions, default protection and reset policy belong to the caller. */
export function mountPresetMenu(slot, { load, mutate, reset, onSelected = async () => {}, onError = () => {}, protectedId = null, confirmDelete = false, maxName = 40, classPrefix = 'xrb' }) {
  const doc = slot.ownerDocument, events = new AbortController(), signal = events.signal;
  slot.innerHTML = `<button type="button" class="xrb-icon-button" data-presets-button aria-label="Presets" aria-haspopup="menu" aria-expanded="false" data-tooltip="Presets">${iconSvg('presets')}</button>
    <div class="menu xrb-preset-menu ${classPrefix}-presets-menu" role="menu" aria-label="Presets" hidden></div>
    <div class="menu xrb-preset-context ${classPrefix}-presets-context" role="menu" aria-label="Preset actions" hidden></div>`;
  const button = slot.querySelector('[data-presets-button]'), menu = slot.querySelector('.xrb-preset-menu'), context = slot.querySelector('.xrb-preset-context');
  let reading = null, readSequence = 0;
  let state = null, editing = null, contextId = null, busy = false, disposed = false, editor = null, dragging = null, destination = null, suppressClick = false;
  function clearDrag() { dragging = destination = null; for (const row of menu.querySelectorAll('[data-preset-id]')) { row.removeAttribute('data-drop'); row.removeAttribute('data-dragging'); } }
  const placement = () => ({ anchor: button, align: 'end' });
  const uniqueName = base => { let name = base.slice(0, maxName), n = 2; while (state.presets.some(p => p.name === name)) { const suffix = ` ${n++}`; name = base.slice(0, maxName - suffix.length) + suffix; } return name; };
  function close() { editor?.dispose(); editor = null; clearDrag(); menu.hidden = context.hidden = true; editing = null; contextId = null; button.setAttribute('aria-expanded', 'false'); }
  function render() {
    if (!state || disposed) return;
    editor?.dispose(); editor = null;
    menu.style.width = editing?.width ? `${editing.width}px` : '';
    menu.innerHTML = state.presets.map(p => `<button type="button" role="menuitemcheckbox" aria-checked="${p.id === state.selected}" draggable="true" data-preset-id="${escapeHtml(p.id)}" data-preset-name="${escapeHtml(p.name)}"><span class="xrb-preset-grip" aria-hidden="true">${iconSvg('grip')}</span><span class="xrb-preset-label">${escapeHtml(p.name)}</span><span class="xrb-preset-check ${classPrefix}-preset-check" aria-hidden="true">${p.id === state.selected ? iconSvg('check') : ''}</span></button>`).join('')
      + `${state.presets.length || editing?.mode === 'add' ? '<hr role="separator">' : ''}${editing?.mode === 'add' ? '' : '<button type="button" role="menuitem" data-preset-add>Add preset</button>'}<hr role="separator"><button type="button" role="menuitem" data-preset-reset>Reset to defaults</button>`;
    if (editing) {
      const row = doc.createElement('div'); row.className = `xrb-preset-edit ${classPrefix}-preset-edit`;
      row.style.height = `${editing.height || 36}px`;
      const target = [...menu.querySelectorAll('[data-preset-id]')].find(p => p.dataset.presetId === editing.id);
      if (editing.mode === 'rename' && target) target.replaceWith(row); else menu.insertBefore(row, menu.querySelector('hr'));
      const edit = editing;
      editor = mountNameEditor(row, { value: edit.value, label: 'Preset name', maxLength: maxName, font: edit.font, reference: menu.querySelector('[data-preset-id]') ?? menu, height: Math.max(24, (edit.height || 36) - 8),
        onCommit: name => { if (editing !== edit) return; editing = null; if (name) void perform(edit.mode, { id: edit.id, name }); else render(); },
        onCancel: () => { editing = null; render(); menu.querySelector('[data-preset-add]')?.focus(); } });
      editor.input.dataset.presetInput = ''; editor.apply.dataset.presetApply = ''; editor.cancel.dataset.presetCancel = '';
    }
    if (!menu.hidden) positionFloating(menu, placement());
  }
  async function perform(operation, args = {}) {
    if (busy || disposed) return;
    busy = true; button.disabled = true;
    try {
      await reading;
      if(disposed)return;
      if (operation === 'reset') { close(); await reset(); state = await load(); }
      else {
        const previous = state.selected;
        state = await mutate(operation, args, state);
        if (disposed) return;
        if (operation === 'select' || previous !== state.selected) { close(); await onSelected(state.selected); } else render();
      }
    } catch (error) {
      if (disposed) return;
      onError(error); state = await load().catch(() => state); render();
    } finally { busy = false; if (!disposed) button.disabled = false; }
  }
  function refreshRead() {
    if(disposed||reading)return reading;
    // A background re-read: the menu shows its own loading text, so the button does not spin.
    const sequence=++readSequence;
    const request=Promise.resolve().then(load).then(next=>{
      if(disposed||sequence!==readSequence)return;
      const changed=JSON.stringify(state)!==JSON.stringify(next);state=next;
      if(!menu.hidden&&!editing&&!dragging&&!busy&&changed){const focused=doc.activeElement?.closest('[data-preset-id]')?.dataset.presetId;render();(focused?menu.querySelector(`[data-preset-id="${CSS.escape(focused)}"]`):menu.querySelector('[aria-checked="true"]'))?.focus();}
    }).catch(error=>{
      if(disposed||sequence!==readSequence||menu.hidden)return;
      onError(error);if(!state)menu.innerHTML='<div role="status">Could not load presets.</div><button type="button" role="menuitem" data-preset-retry>Retry</button>';
      positionFloating(menu,placement());
    }).finally(()=>{if(reading===request)reading=null;});
    reading=request;return request;
  }
  function open() {
    if (busy || disposed) return;
    editing=null;menu.hidden=false;button.setAttribute('aria-expanded','true');
    if(state)render();else menu.innerHTML='<div role="status">Loading presets…</div>';
    positionFloating(menu,placement());(menu.querySelector('[aria-checked="true"]')??menu.querySelector('button'))?.focus();
    void refreshRead();
  }
  function keys(event, targetMenu) {
    if (event.target.matches('[data-preset-input]')) {
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = [...targetMenu.querySelectorAll('button[role]')].filter(b => !b.hidden && !b.disabled);
    if (!items.length) return;
    event.preventDefault(); const at = items.indexOf(doc.activeElement), index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[index].focus();
  }
  button.addEventListener('click', () => { if (menu.hidden) void open(); else close(); }, { signal });
  menu.addEventListener('click', event => {
    if (busy || suppressClick) { suppressClick = false; return; }
    if(event.target.closest('[data-preset-retry]')){void refreshRead();return;}
    const item = event.target.closest('[data-preset-id]');
    if (item) { void perform('select', { id: item.dataset.presetId }); return; }
    if (event.target.closest('[data-preset-add]')) { editing = { mode: 'add', value: uniqueName('Preset'), width: menu.getBoundingClientRect().width, height: menu.querySelector('[data-preset-add]').getBoundingClientRect().height }; render(); }
    if (event.target.closest('[data-preset-reset]')) void perform('reset');
  }, { signal });
  menu.addEventListener('keydown', event => {
    const row = event.target.closest('[data-preset-id]');
    if (row && event.altKey && ['ArrowUp','ArrowDown'].includes(event.key) && !busy) {
      event.preventDefault(); const from = state.presets.findIndex(p => p.id === row.dataset.presetId), index = Math.max(0,Math.min(state.presets.length-1,from+(event.key === 'ArrowUp' ? -1 : 1)));
      if (index !== from) void perform('reorder',{ id:row.dataset.presetId,index }).then(()=>menu.querySelector(`[data-preset-id="${CSS.escape(row.dataset.presetId)}"]`)?.focus());
    } else keys(event, menu);
  }, { signal });
  menu.addEventListener('dragstart', event => {
    const row = event.target.closest('[data-preset-id]'); if (!row || busy || editing) { event.preventDefault(); return; }
    context.hidden = true; dragging = row.dataset.presetId; row.dataset.dragging = '';
    event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain',dragging);
  }, { signal });
  menu.addEventListener('dragover', event => {
    if (!dragging || busy) return;
    const row = event.target.closest('[data-preset-id]'); if (!row) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'move';
    for(const item of menu.querySelectorAll('[data-drop]'))item.removeAttribute('data-drop');
    const after = event.clientY > row.getBoundingClientRect().top + row.getBoundingClientRect().height/2;
    row.dataset.drop = after ? 'after' : 'before'; destination = { id:row.dataset.presetId, after };
  }, { signal });
  menu.addEventListener('drop', event => {
    if (!dragging || !destination || busy) return;
    event.preventDefault(); const id = dragging, remaining = state.presets.filter(p=>p.id!==id), index = destination.id === id ? state.presets.findIndex(p=>p.id===id) : remaining.findIndex(p=>p.id===destination.id)+(destination.after?1:0);
    const previous = state.presets.findIndex(p=>p.id===id); clearDrag(); suppressClick = true; setTimeout(()=>{suppressClick=false},0);
    if (index !== previous) void perform('reorder',{id,index});
  }, { signal });
  menu.addEventListener('dragend', clearDrag, { signal });
  menu.addEventListener('contextmenu', event => {
    const item = event.target.closest('[data-preset-id]'); if (!item || busy) return;
    event.preventDefault(); contextId = item.dataset.presetId;
    const locked = contextId === protectedId;
    context.innerHTML = `<button type="button" role="menuitem" data-preset-action="rename" ${locked ? 'hidden' : ''}>Rename</button><button type="button" role="menuitem" data-preset-action="duplicate">Duplicate</button><button type="button" role="menuitem" data-preset-action="delete" ${locked ? 'hidden' : ''} ${state.presets.length <= 1 ? 'disabled' : ''}>Delete</button>`;
    context.hidden = false; positionFloating(context, { x: event.clientX, y: event.clientY }); context.querySelector('button:not(:disabled):not([hidden])')?.focus();
  }, { signal });
  context.addEventListener('keydown', event => keys(event, context), { signal });
  context.addEventListener('click', event => {
    const item = event.target.closest('[data-preset-action]'), operation = item?.dataset.presetAction, id = contextId;
    if (!operation || !id || busy) return;
    if (operation === 'delete' && confirmDelete && item.dataset.confirmed === undefined) { item.dataset.confirmed = ''; item.textContent = 'Confirm delete'; item.classList.add('danger-item'); return; }
    const preset = state.presets.find(p => p.id === id); if (!preset) return;
    context.hidden = true; contextId = null;
    if (operation === 'rename') { const source = [...menu.querySelectorAll('[data-preset-id]')].find(row => row.dataset.presetId === id), style = doc.defaultView.getComputedStyle(source); editing = { mode: 'rename', id, value: preset.name, font: {fontSize:style.fontSize,fontFamily:style.fontFamily,lineHeight:style.lineHeight,letterSpacing:style.letterSpacing}, width: menu.getBoundingClientRect().width, height: [...menu.querySelectorAll('[data-preset-id]')].find(row => row.dataset.presetId === id)?.getBoundingClientRect().height }; render(); }
    else void perform(operation, { id, ...(operation === 'duplicate' ? { name: uniqueName(`${preset.name.slice(0, maxName - 5)} copy`) } : {}) });
  }, { signal });
  doc.addEventListener('pointerdown', event => { if (!slot.contains(event.target)) close(); }, { capture: true, signal });
  doc.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden && !event.defaultPrevented) { close(); button.focus(); } }, { signal });
  doc.addEventListener('scroll', () => { if (!menu.hidden) positionFloating(menu, placement()); }, { capture: true, signal });
  doc.defaultView.addEventListener('resize', close, { signal });
  void refreshRead();
  return { close, refresh(next) { if (next) { readSequence++; state = next; if (!editing) render(); } else if (!menu.hidden && !editing) void refreshRead(); }, dispose() { disposed = true; events.abort(); slot.replaceChildren(); } };
}
