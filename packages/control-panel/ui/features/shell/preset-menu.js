import { positionFloating, enhanceSelect } from '../../design-system/design-system.js';
// Node unit tests load this script without a DOM and cannot read .tsx; the browser always has a document.
const { bindPresetReorder, drawPresetMenu, drawPresetSave } = typeof document === 'undefined' ? {} : await import('./preset-menu-view.tsx');

/**
 * Shared preset UI. Persistence, revisions, default protection and reset policy belong to the caller.
 * A `selected` id that is not in `presets` means custom values: no preset is checked, a Custom row heads the list and
 * the button shows a dot. Presets are overwritten only through Save preset, whose dialog calls `mutate('save', { id })`
 * for an existing preset or `mutate('save', { name })` for a new one.
 * `readOnlyIds` (a Set), and listed presets marked `readOnly: true`, cannot be renamed, deleted or overwritten by
 * Save preset; they can be chosen and duplicated. `protectedId` and `builtIn` rows cannot be renamed or deleted, but can be
 * overwritten. A `workspaceOverride` on a built-in row can be restored. Every listed preset can be reordered. With
 * `customValues: false` the menu only chooses and manages presets: no Custom row, Save preset… or Reset to defaults.
 * `confirmText(id)` words a preset's delete confirmation (default "Confirm delete").
 * With `bound`, an action acts on exactly what was shown when it was taken: a row on the list it was drawn from, the Save
 * dialog on the list it opened with, even when a newer read arrives before it runs. `mutate` then gets that list, whose
 * revision the caller sends, so a list changed elsewhere meanwhile is refused instead of edited.
 * `onChoose(id)` hears a row's click at once, before the wait for a list read still out and before `mutate('select')`;
 * the function it returns is called once that choice has ended, whether it was made or refused.
 * `readOnRefresh()` says whether mounting or refreshing without a list reads it; opening the menu and Retry always read.
 * `scope()` identifies the list currently shown. Changing it closes the list and invalidates reads, edits and dialogs.
 */
export function mountPresetMenu(slot, { load, mutate, reset, onSelected = async () => {}, onChoose = () => () => {}, onError = () => {}, protectedId = null, readOnlyIds = new Set(), customValues = true, confirmText = () => 'Confirm delete', confirmDelete = false, maxName = 40, classPrefix = 'xrb', label = 'Presets', bound = false, nameProblem = () => null, disabledReason = () => null, waitForInitialLoad = false, readOnRefresh = () => true, scope = () => null }) {
  const doc = slot.ownerDocument, events = new AbortController(), signal = events.signal;
  // `label` names the button and its menu (a function is read again on each sync: the Run menu names its platform).
  const name = () => (typeof label === 'function' ? label() : label);
  // The components are drawn with the same name every time: after this draw the script alone keeps the button's label,
  // tooltip and state attributes (sync), and an unchanged prop makes React write nothing over them.
  const initialName = name(), drawMenu = drawPresetMenu(slot);
  let notice = null, contextView = null, contextSnapshot = null;
  const view = () => {
    const edit = editing, pending = menu && edit ? menu.querySelector('[data-preset-id]') ?? menu : null;
    return { classPrefix, name: initialName, content: notice ?? (state ? 'rows' : 'none'), selected: state?.selected, custom: isCustom(), withActions: customValues,
      presets: (state?.presets ?? []).map(p => ({ id: p.id, name: p.name })), context: contextView,
      editing: edit ? { id: edit.id, replacesRow: edit.mode === 'rename' && !!state?.presets.some(p => p.id === edit.id), value: edit.value, maxName, height: edit.height || 36, anchorLeft: pending.getBoundingClientRect().left,
        type: { fontSize: edit.font.fontSize, fontFamily: edit.font.fontFamily, lineHeight: edit.font.lineHeight, letterSpacing: edit.font.letterSpacing, fontWeight: '400' },
        onFinish: (save, value) => {
          if (editing !== edit) return;
          if (!save) { editing = null; render(); menu.querySelector('[data-preset-store]')?.focus(); return; }
          editing = null;
          const problem = value ? nameProblem(value) : null;
          if (problem) { onError(new Error(problem)); render(); } else if (value) void perform(edit.mode, { id: edit.id, name: value }); else render();
        } } : null };
  };
  const draw = () => drawMenu(view());
  drawMenu({ classPrefix, name: initialName, content: 'none', presets: [], selected: '', custom: false, withActions: customValues, editing: null, context: null });
  const button = slot.querySelector('[data-presets-button]'), menu = slot.querySelector('.ds-preset-menu'), context = slot.querySelector('.ds-preset-context');
  let reading = null, readSequence = 0, scopedTo = scope(), scopeVersion = 0;
  let state = null, shown = null, editing = null, contextId = null, busy = false, disposed = false, origin = null, saveDialog = null, closeSave = null;
  const reorder = bindPresetReorder(menu, { ids: () => shown?.presets.map(preset => preset.id) ?? [], allowed: () => !busy && !editing && !menu.hidden,
    begin: () => { context.hidden = true; }, commit: move => perform('reorder', move), signal });
  const isCustom = () => customValues && !!state && !state.presets.some(p => p.id === state.selected);
  const readOnly = preset => readOnlyIds.has(preset.id) || !!preset.readOnly;
  /** The button's dot and label follow custom values; the last preset in use is where Save preset starts. */
  function sync() {
    if (state && !isCustom()) origin = state.selected; else if (origin && !state?.presets.some(p => p.id === origin)) origin = null;
    const custom = isCustom();
    button.classList.toggle('ds-presets-custom', custom);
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
  const placement = () => ({ anchor: button, align: 'end' });
  const uniqueName = base => { let name = base.slice(0, maxName), n = 2; while (state.presets.some(p => p.name === name)) { const suffix = ` ${n++}`; name = base.slice(0, maxName - suffix.length) + suffix; } return name; };
  function close() { reorder.clear(); menu.hidden = context.hidden = true; editing = null; contextId = contextSnapshot = null; button.setAttribute('aria-expanded', 'false'); }
  function syncScope() {
    const next = scope();
    if (next === scopedTo) return false;
    scopedTo = next; scopeVersion++; readSequence++; reading = null;
    close(); closeSave?.(false);
    state = shown = origin = notice = contextView = null;
    sync(); draw(); syncLock();
    return true;
  }
  function render() {
    if (!state || disposed) return;
    notice = null;
    menu.style.width = editing?.width ? `${editing.width}px` : '';
    sync(); shown = state;
    draw();
    if (!menu.hidden) positionFloating(menu, placement());
  }
  async function perform(operation, { context: opened, ...args } = {}) {
    if (busy || disposed || syncScope() || lockedReason) return;
    // Reset stages every value before any read, so it stops here while the panel is away, not after the wait.
    if (operation === 'reset' && slot.ownerDocument.xrbPanelRestarting) return;
    // Captured before any wait: the list this action was taken on (the rows drawn, or the Save dialog's list).
    const captured = bound || operation === 'reorder' ? (opened ?? shown ?? state) : null, version = scopeVersion;
    const current = () => !disposed && !syncScope() && version === scopeVersion;
    busy = true; button.disabled = true;
    const chosen = operation === 'select' ? onChoose(args.id) : null;
    try {
      await reading;
      if (!current()) return;
      if (operation === 'reset') {
        close(); await reset(); const next = await load();
        if (current()) { state = next; sync(); }
      } else {
        const previous = state.selected, next = await mutate(operation, args, captured ?? state);
        if (!current()) return;
        state = next; sync();
        if (operation === 'select' || previous !== state?.selected) { close(); await onSelected(state?.selected); } else render();
      }
    } catch (error) {
      if (!current()) return;
      onError(error); const next = await load().catch(() => state);
      if (current()) { state = next; sync(); render(); }
    } finally { chosen?.(); busy = false; if (!disposed) button.disabled = !!lockedReason; }
  }
  function finishInitialLoad() {
    if (!initialLoadPending) return;
    initialLoadPending = false;
    syncLock();
  }
  function showReadError() { notice = 'error'; draw(); }
  function refreshRead() {
    if (disposed) return;
    syncScope();
    if (reading) return reading;
    const sequence=++readSequence;
    const request=Promise.resolve().then(load).then(next=>{
      if(disposed||syncScope()||sequence!==readSequence)return;
      const changed=JSON.stringify(state)!==JSON.stringify(next);state=next;finishInitialLoad();syncLock();sync();
      if(!menu.hidden&&!editing&&!reorder.dragging&&!busy&&changed){const focused=doc.activeElement?.closest('[data-preset-id]')?.dataset.presetId;render();(focused?menu.querySelector(`[data-preset-id="${CSS.escape(focused)}"]`):menu.querySelector('[aria-checked="true"]'))?.focus();}
    }).catch(error=>{
      if(disposed||syncScope()||sequence!==readSequence)return;
      finishInitialLoad(); // After a failed first read the menu must be reachable to retry.
      if(menu.hidden)return;
      onError(error);if(!state)showReadError();
      positionFloating(menu,placement());
    }).finally(()=>{if(reading===request)reading=null;});
    reading=request;return request;
  }
  function open() {
    if (button.disabled || disposed || syncScope()) return;
    editing=null;menu.hidden=false;button.setAttribute('aria-expanded','true');
    if(state)render();else if(waitForInitialLoad)showReadError();else { notice='loading'; draw(); }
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
    if (reorder.consumeClick() || busy) return;
    if(event.target.closest('[data-preset-retry]')){void refreshRead();return;}
    const item = event.target.closest('[data-preset-id]');
    if (item) { void perform('select', { id: item.dataset.presetId }); return; }
    if (event.target.closest('[data-preset-store]')) { close(); openSave(); }
    if (event.target.closest('[data-preset-reset]')) void perform('reset');
  }, { signal });
  menu.addEventListener('keydown', event => { if (!reorder.key(event)) keys(event, menu); }, { signal });
  menu.addEventListener('contextmenu', event => {
    const item = event.target.closest('[data-preset-id]'); if (!item || busy) return;
    event.preventDefault(); contextId = item.dataset.presetId; contextSnapshot = shown;
    const preset = shown.presets.find(p => p.id === contextId); if (!preset) return;
    const readonly = readOnly(preset);
    contextView = { locked: contextId === protectedId || !!preset.builtIn || readonly,
      restoreShipped: !!preset.builtIn && !!preset.workspaceOverride && !readonly }; draw();
    context.hidden = false; positionFloating(context, { x: event.clientX, y: event.clientY }); context.querySelector('button:not(:disabled):not([hidden])')?.focus();
  }, { signal });
  context.addEventListener('keydown', event => keys(event, context), { signal });
  context.addEventListener('click', event => {
    const item = event.target.closest('[data-preset-action]'), operation = item?.dataset.presetAction, id = contextId;
    if (!operation || !id || busy) return;
    if (operation === 'delete' && confirmDelete && item.dataset.confirmed === undefined) { contextView = { ...contextView, confirmText: confirmText(id) }; draw(); return; }
    const preset = state.presets.find(p => p.id === id); if (!preset) return;
    context.hidden = true; contextId = null;
    const snapshot = contextSnapshot; contextSnapshot = null;
    if (operation === 'restore') { void perform(operation, { id, context: snapshot }); return; }
    if (operation === 'rename') { const source = [...menu.querySelectorAll('[data-preset-id]')].find(row => row.dataset.presetId === id), style = doc.defaultView.getComputedStyle(source); editing = { mode: 'rename', id, value: preset.name, font: {fontSize:style.fontSize,fontFamily:style.fontFamily,lineHeight:style.lineHeight,letterSpacing:style.letterSpacing}, width: menu.getBoundingClientRect().width, height: [...menu.querySelectorAll('[data-preset-id]')].find(row => row.dataset.presetId === id)?.getBoundingClientRect().height }; render(); }
    else void perform(operation, { id, ...(operation === 'duplicate' ? { name: uniqueName(`${preset.name.slice(0, maxName - 5)} copy`) } : {}) });
  }, { signal });
  /** Save preset: the current values replace a chosen preset, or become a new one. Nothing is written before Save. */
  function openSave() {
    if (busy || disposed || !state) return;
    closeSave?.(false);
    const dialog = saveDialog = doc.createElement('dialog');
    dialog.className = `ds-dialog ds-dialog-small ds-preset-save ${classPrefix}-preset-save`;
    const title = 'Save preset', opened = shown ?? state, targets = opened.presets.filter(p => !readOnly(p));
    const start = isCustom() ? origin : opened.selected;
    dialog.setAttribute('aria-label', title);
    const disposeForm = drawPresetSave(dialog, { title, targets: targets.map(p => ({ id: p.id, name: p.name })), start: targets.some(p => p.id === start) ? start : null, maxName });
    doc.body.append(dialog);
    const target = dialog.querySelector('[data-preset-save-target]'), nameField = dialog.querySelector('[data-preset-save-name-field]'), name = dialog.querySelector('[data-preset-save-name]'), error = dialog.querySelector('[data-preset-save-error]'), save = dialog.querySelector('[data-preset-save-ok]');
    const disposeSelect = enhanceSelect(target);
    const showName = () => { nameField.hidden = !!target.value; save.disabled = !target.value && !name.value.trim(); };
    const finish = (focus = true) => { disposeSelect(); disposeForm(); dialog.close(); dialog.remove(); if (saveDialog === dialog) { saveDialog = null; closeSave = null; } if (focus) button.focus(); };
    closeSave = finish;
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
  if (readOnRefresh()) void refreshRead();
  syncLock();
  return { close, refresh(next) {
    syncScope(); syncLock();
    if (next !== undefined) {
      readSequence++; reading = null; state = next; finishInitialLoad(); sync();
      if (!editing && !reorder.dragging) { if (state) render(); else { close(); draw(); } }
    } else if (!editing && readOnRefresh()) void refreshRead();
  }, dispose() { disposed = true; events.abort(); closeSave?.(false); drawMenu.dispose(); } };
}
