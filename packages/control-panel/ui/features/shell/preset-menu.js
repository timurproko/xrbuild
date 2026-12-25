import { iconSvg, positionFloating, enhanceSelect } from '../../design-system/design-system.js';
import { mountNameEditor } from './name-editor.js';

const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Shared preset UI. Persistence, revisions, default protection and reset policy belong to the caller.
 * A `selected` id that is not in `presets` means custom values: no preset is checked, a Custom row heads the list and
 * the button shows a dot. Presets are overwritten only through Save preset, whose dialog calls `mutate('save', { id })`
 * for an existing preset or `mutate('save', { name })` for a new one.
 * `readOnlyIds` (a Set), and listed presets marked `readOnly: true`, cannot be renamed, deleted, dragged or overwritten by
 * Save preset; they can be chosen and duplicated. `protectedId` cannot be renamed, deleted or dragged. With
 * `customValues: false` the menu only chooses and manages presets: no Custom row, Save preset… or Reset to defaults.
 * `confirmText(id)` words a preset's delete confirmation (default "Confirm delete").
 * With `bound`, an action acts on exactly what was shown when it was taken: a row on the list it was drawn from, the Save
 * dialog on the list it opened with, even when a newer read arrives before it runs. `mutate` then gets that list, whose
 * revision the caller sends, so a list changed elsewhere meanwhile is refused instead of edited.
 * `onChoose(id)` hears a row's click at once, before the wait for a list read still out and before `mutate('select')`;
 * the function it returns is called once that choice has ended, whether it was made or refused.
 * `readOnRefresh()` says whether `refresh()` without a list reads it again; opening the menu and Retry always read.
 */
export function mountPresetMenu(slot, { load, mutate, reset, onSelected = async () => {}, onChoose = () => () => {}, onError = () => {}, protectedId = null, readOnlyIds = new Set(), customValues = true, confirmText = () => 'Confirm delete', confirmDelete = false, maxName = 40, classPrefix = 'xrb', label = 'Presets', bound = false, nameProblem = () => null, disabledReason = () => null, waitForInitialLoad = false, readOnRefresh = () => true }) {
  const doc = slot.ownerDocument, events = new AbortController(), signal = events.signal;
  // `label` names the button and its menu (a function is read again on each sync: the Run menu names its platform).
  const name = () => escapeHtml(typeof label === 'function' ? label() : label);
  slot.innerHTML = `<button type="button" class="xrb-icon-button" data-presets-button aria-label="${name()}" aria-haspopup="menu" aria-expanded="false" data-tooltip="${name()}">${iconSvg('presets')}</button>
    <div class="menu xrb-preset-menu ${classPrefix}-presets-menu" role="menu" aria-label="${name()}" hidden></div>
    <div class="menu xrb-preset-context ${classPrefix}-presets-context" role="menu" aria-label="Preset actions" hidden></div>`;
  const button = slot.querySelector('[data-presets-button]'), menu = slot.querySelector('.xrb-preset-menu'), context = slot.querySelector('.xrb-preset-context');
  let reading = null, readSequence = 0;
  let state = null, shown = null, editing = null, contextId = null, busy = false, disposed = false, editor = null, dragging = null, destination = null, suppressClick = false, origin = null, saveDialog = null;
  const isCustom = () => customValues && !!state && !state.presets.some(p => p.id === state.selected);
  const readOnly = id => readOnlyIds.has(id) || !!state?.presets.find(p => p.id === id)?.readOnly;
  const locked = id => id === protectedId || readOnly(id);
  /** The button's dot and label follow custom values; the last preset in use is where Save preset starts. */
  function sync() {
    if (!state) return;
    if (!isCustom()) origin = state.selected; else if (origin && !state.presets.some(p => p.id === origin)) origin = null;
    const custom = isCustom();
    button.classList.toggle('xrb-presets-custom', custom);
    const text = typeof label === 'function' ? label() : label;
    menu.setAttribute('aria-label', text);
    if (!button.disabled) { button.setAttribute('aria-label', custom ? `${text}: custom values` : text); button.dataset.tooltip = custom ? 'Custom values' : text; }
  }
  // `disabledReason()` names why the whole menu is unavailable now (the Run menu while its app runs); read on every refresh.
  let lockedReason = null, initialLoadPending = waitForInitialLoad;
  function syncLock() {
    const reason = disabledReason() || (initialLoadPending ? 'Loading presets…' : null);
    if (reason === lockedReason) return;
    lockedReason = reason;
    if (reason) close();
    button.disabled = busy || !!reason;
    const text = typeof label === 'function' ? label() : label;
    if (reason) { button.dataset.tooltip = reason; button.setAttribute('aria-label', `${text}: ${reason}`); }
    else { button.dataset.tooltip = text; button.setAttribute('aria-label', text); sync(); }
  }
  function clearDrag() { dragging = destination = null; for (const row of menu.querySelectorAll('[data-preset-id]')) { row.removeAttribute('data-drop'); row.removeAttribute('data-dragging'); } }
  const placement = () => ({ anchor: button, align: 'end' });
  const uniqueName = base => { let name = base.slice(0, maxName), n = 2; while (state.presets.some(p => p.name === name)) { const suffix = ` ${n++}`; name = base.slice(0, maxName - suffix.length) + suffix; } return name; };
  function close() { editor?.dispose(); editor = null; clearDrag(); menu.hidden = context.hidden = true; editing = null; contextId = null; button.setAttribute('aria-expanded', 'false'); }
  function render() {
    if (!state || disposed) return;
    editor?.dispose(); editor = null;
    menu.style.width = editing?.width ? `${editing.width}px` : '';
    sync(); shown = state;
    menu.innerHTML = (isCustom() ? `<button type="button" class="xrb-preset-custom ${classPrefix}-preset-custom" role="menuitemcheckbox" aria-checked="true" data-preset-custom data-preset-name="Custom"><span class="xrb-preset-label">Custom</span><span class="xrb-preset-check ${classPrefix}-preset-check" aria-hidden="true">${iconSvg('check')}</span></button><hr role="separator">` : '') + state.presets.map(p => `<button type="button" role="menuitemcheckbox" aria-checked="${p.id === state.selected}" draggable="${!readOnly(p.id)}" data-preset-id="${escapeHtml(p.id)}" data-preset-name="${escapeHtml(p.name)}"><span class="xrb-preset-grip" aria-hidden="true">${iconSvg('grip')}</span><span class="xrb-preset-label">${escapeHtml(p.name)}</span><span class="xrb-preset-check ${classPrefix}-preset-check" aria-hidden="true">${p.id === state.selected ? iconSvg('check') : ''}</span></button>`).join('')
      + (customValues ? `${state.presets.length ? '<hr role="separator">' : ''}<button type="button" role="menuitem" data-preset-store>Save preset…</button><hr role="separator"><button type="button" role="menuitem" data-preset-reset>Reset to defaults</button>` : '');
    if (editing) {
      const row = doc.createElement('div'); row.className = `xrb-preset-edit ${classPrefix}-preset-edit`;
      row.style.height = `${editing.height || 36}px`;
      const target = [...menu.querySelectorAll('[data-preset-id]')].find(p => p.dataset.presetId === editing.id);
      if (editing.mode === 'rename' && target) target.replaceWith(row); else menu.insertBefore(row, menu.querySelector('hr') ?? null);
      const edit = editing;
      editor = mountNameEditor(row, { value: edit.value, label: 'Preset name', maxLength: maxName, font: edit.font, reference: menu.querySelector('[data-preset-id]') ?? menu, height: Math.max(24, (edit.height || 36) - 8),
        onCommit: name => {
          if (editing !== edit) return;
          editing = null;
          const problem = name ? nameProblem(name) : null;
          if (problem) { onError(new Error(problem)); render(); } else if (name) void perform(edit.mode, { id: edit.id, name }); else render();
        },
        onCancel: () => { editing = null; render(); menu.querySelector('[data-preset-store]')?.focus(); } });
      editor.input.dataset.presetInput = ''; editor.apply.dataset.presetApply = ''; editor.cancel.dataset.presetCancel = '';
    }
    if (!menu.hidden) positionFloating(menu, placement());
  }
  async function perform(operation, { context: opened, ...args } = {}) {
    if (busy || disposed) return;
    // Reset stages every value before any read, so it stops here while the panel is away, not after the wait.
    if (operation === 'reset' && slot.ownerDocument.xrbPanelRestarting) return;
    // Captured before any wait: the list this action was taken on (the rows drawn, or the Save dialog's list).
    const captured = bound ? (opened ?? shown ?? state) : null;
    busy = true; button.disabled = true;
    const chosen = operation === 'select' ? onChoose(args.id) : null;
    try {
      await reading;
      if(disposed)return;
      if (operation === 'reset') { close(); await reset(); state = await load(); sync(); }
      else {
        const previous = state.selected;
        state = await mutate(operation, args, captured ?? state); sync();
        if (disposed) return;
        if (operation === 'select' || previous !== state.selected) { close(); await onSelected(state.selected); } else render();
      }
    } catch (error) {
      if (disposed) return;
      onError(error); state = await load().catch(() => state); sync(); render();
    } finally { chosen?.(); busy = false; if (!disposed) button.disabled = !!lockedReason; }
  }
  function finishInitialLoad() {
    if (!initialLoadPending) return;
    initialLoadPending = false;
    syncLock();
  }
  function showReadError() {
    menu.innerHTML = '<div role="status">Could not load presets.</div><button type="button" role="menuitem" data-preset-retry>Retry</button>';
  }
  function refreshRead() {
    if(disposed||reading)return reading;
    const sequence=++readSequence;
    const request=Promise.resolve().then(load).then(next=>{
      if(disposed||sequence!==readSequence)return;
      const changed=JSON.stringify(state)!==JSON.stringify(next);state=next;finishInitialLoad();sync();
      if(!menu.hidden&&!editing&&!dragging&&!busy&&changed){const focused=doc.activeElement?.closest('[data-preset-id]')?.dataset.presetId;render();(focused?menu.querySelector(`[data-preset-id="${CSS.escape(focused)}"]`):menu.querySelector('[aria-checked="true"]'))?.focus();}
    }).catch(error=>{
      if(disposed||sequence!==readSequence)return;
      finishInitialLoad(); // After a failed first read the menu must be reachable to retry.
      if(menu.hidden)return;
      onError(error);if(!state)showReadError();
      positionFloating(menu,placement());
    }).finally(()=>{if(reading===request)reading=null;});
    reading=request;return request;
  }
  function open() {
    if (button.disabled || disposed) return;
    editing=null;menu.hidden=false;button.setAttribute('aria-expanded','true');
    if(state)render();else if(waitForInitialLoad)showReadError();else menu.innerHTML='<div role="status">Loading presets…</div>';
    positionFloating(menu,placement());(menu.querySelector('[aria-checked="true"]')??menu.querySelector('button'))?.focus();
    if (state || !waitForInitialLoad) void refreshRead();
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
    if (event.target.closest('[data-preset-store]')) { close(); openSave(); }
    if (event.target.closest('[data-preset-reset]')) void perform('reset');
  }, { signal });
  menu.addEventListener('keydown', event => {
    const row = event.target.closest('[data-preset-id]');
    if (row && !readOnly(row.dataset.presetId) && event.altKey && ['ArrowUp','ArrowDown'].includes(event.key) && !busy) {
      event.preventDefault(); const from = state.presets.findIndex(p => p.id === row.dataset.presetId), index = Math.max(0,Math.min(state.presets.length-1,from+(event.key === 'ArrowUp' ? -1 : 1)));
      if (index !== from) void perform('reorder',{ id:row.dataset.presetId,index }).then(()=>menu.querySelector(`[data-preset-id="${CSS.escape(row.dataset.presetId)}"]`)?.focus());
    } else keys(event, menu);
  }, { signal });
  menu.addEventListener('dragstart', event => {
    const row = event.target.closest('[data-preset-id]'); if (!row || busy || editing || readOnly(row.dataset.presetId)) { event.preventDefault(); return; }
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
    const fixed = locked(contextId);
    context.innerHTML = `<button type="button" role="menuitem" data-preset-action="rename" ${fixed ? 'hidden' : ''}>Rename</button><button type="button" role="menuitem" data-preset-action="duplicate">Duplicate</button><button type="button" role="menuitem" data-preset-action="delete" ${fixed ? 'hidden' : ''}>Delete</button>`;
    context.hidden = false; positionFloating(context, { x: event.clientX, y: event.clientY }); context.querySelector('button:not(:disabled):not([hidden])')?.focus();
  }, { signal });
  context.addEventListener('keydown', event => keys(event, context), { signal });
  context.addEventListener('click', event => {
    const item = event.target.closest('[data-preset-action]'), operation = item?.dataset.presetAction, id = contextId;
    if (!operation || !id || busy) return;
    if (operation === 'delete' && confirmDelete && item.dataset.confirmed === undefined) { item.dataset.confirmed = ''; item.textContent = confirmText(id); item.classList.add('danger-item'); return; }
    const preset = state.presets.find(p => p.id === id); if (!preset) return;
    context.hidden = true; contextId = null;
    if (operation === 'rename') { const source = [...menu.querySelectorAll('[data-preset-id]')].find(row => row.dataset.presetId === id), style = doc.defaultView.getComputedStyle(source); editing = { mode: 'rename', id, value: preset.name, font: {fontSize:style.fontSize,fontFamily:style.fontFamily,lineHeight:style.lineHeight,letterSpacing:style.letterSpacing}, width: menu.getBoundingClientRect().width, height: [...menu.querySelectorAll('[data-preset-id]')].find(row => row.dataset.presetId === id)?.getBoundingClientRect().height }; render(); }
    else void perform(operation, { id, ...(operation === 'duplicate' ? { name: uniqueName(`${preset.name.slice(0, maxName - 5)} copy`) } : {}) });
  }, { signal });
  /** Save preset: the current values replace a chosen preset, or become a new one. Nothing is written before Save. */
  function openSave() {
    if (busy || disposed || !state) return;
    saveDialog?.remove();
    const dialog = saveDialog = doc.createElement('dialog');
    dialog.className = `xrb-dialog xrb-preset-save ${classPrefix}-preset-save`;
    const title = 'Save preset', opened = state, targets = state.presets.filter(p => !readOnly(p.id)), start = isCustom() ? origin : state.selected;
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML = `<form method="dialog" class="xrb-stack"><div class="xrb-dialog-header"><h3>${escapeHtml(title)}</h3><button type="button" class="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" data-preset-save-close>${iconSvg('close')}</button></div>
      <label><span>Save to</span><select data-preset-save-target><option value="">New preset…</option>${targets.map(p => `<option value="${escapeHtml(p.id)}" ${p.id === start ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select></label>
      <label data-preset-save-name-field><span>Name</span><input data-preset-save-name maxlength="${maxName}" autocomplete="off" value=""><span class="xrb-help field-error" data-preset-save-error hidden></span></label>
      <div class="xrb-dialog-actions"><button type="button" class="action-button" data-preset-save-cancel data-away-safe>Cancel</button><button type="submit" class="action-button primary" data-preset-save-ok>Save</button></div></form>`;
    doc.body.append(dialog);
    const target = dialog.querySelector('[data-preset-save-target]'), nameField = dialog.querySelector('[data-preset-save-name-field]'), name = dialog.querySelector('[data-preset-save-name]'), error = dialog.querySelector('[data-preset-save-error]'), save = dialog.querySelector('[data-preset-save-ok]');
    const disposeSelect = enhanceSelect(target);
    const showName = () => { nameField.hidden = !!target.value; save.disabled = !target.value && !name.value.trim(); };
    const finish = () => { disposeSelect(); dialog.close(); dialog.remove(); if (saveDialog === dialog) saveDialog = null; button.focus(); };
    target.addEventListener('change', () => { if (!target.value) name.value = ''; error.hidden = true; showName(); if (!target.value) name.focus(); });
    name.addEventListener('input', () => { error.hidden = true; showName(); });
    dialog.querySelector('[data-preset-save-cancel]').addEventListener('click', finish);
    dialog.querySelector('[data-preset-save-close]').addEventListener('click', finish);
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(); });
    dialog.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      if (save.disabled) return;
      const id = target.value, label = name.value.trim();
      if (!id && !label) { error.textContent = 'Enter a name.'; error.hidden = false; name.focus(); return; }
      const problem = id ? null : nameProblem(label);
      if (problem) { error.textContent = problem; error.hidden = false; name.focus(); return; }
      if (!id && (bound ? opened : state).presets.some(p => p.name === label)) { error.textContent = 'A preset with this name already exists.'; error.hidden = false; name.focus(); return; }
      finish(); void perform('save', { ...(id ? { id } : { name: label.slice(0, maxName) }), context: opened });
    });
    showName(); dialog.showModal(); (target.value ? dialog.querySelector('[data-preset-save-ok]') : name).focus();
  }
  doc.addEventListener('pointerdown', event => { if (!slot.contains(event.target)) close(); }, { capture: true, signal });
  doc.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden && !event.defaultPrevented) { event.preventDefault(); close(); button.focus(); } }, { signal });
  doc.addEventListener('scroll', () => { if (!menu.hidden) positionFloating(menu, placement()); }, { capture: true, signal });
  doc.defaultView.addEventListener('resize', close, { signal });
  void refreshRead();
  syncLock();
  return { close, refresh(next) { syncLock(); if (next) { readSequence++; state = next; finishInitialLoad(); sync(); if (!editing) render(); } else if (!editing && readOnRefresh()) void refreshRead(); }, dispose() { disposed = true; events.abort(); saveDialog?.remove(); slot.replaceChildren(); } };
}
