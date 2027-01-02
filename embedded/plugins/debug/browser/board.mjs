// The Debug page's board: the active preset's cards with remove and drag reordering, the library of available
// cards grouped by source, and the presets menu. Every board edit saves into the active preset in the workspace
// (PUT /api/debug/presets). Mounted by the core /debug/ page; the card library and the topic client stay
// separate modules so the app page card and the later overlay can use them without the board.
import { CORE_TOPICS, defaultReason, loadCards, widgetItems } from './cards.mjs';
import { createDebugClient } from './client.mjs';
import { pluginTopic, pluginReason } from './topic-sources.mjs';
import { addCard, deletePreset, moveCard, removeCard, renamePreset, setCards, reorderPreset, setOverlay, setCamera, setWidth, cardKey, cardTopic, addWidget, overlayDefaults, CUSTOM, TOOLBAR_EDGES, forkCustom, savePresetFrom, setHidden } from './presets.mjs';

/**
 * The library: every known topic (core topics, the running app's declarations and topics the preset lists),
 * grouped by source, each with whether it is on the board and why it shows no live data.
 */
export function libraryGroups({ declarations = new Map(), values = new Map(), plugins = [], running = false, cards = [], appName = null }) {
  const topics = new Map();
  for (const [topic, declaration] of Object.entries(CORE_TOPICS)) topics.set(topic, { declaration, declared: false });
  for (const plugin of plugins) for (const declaration of plugin.topics) topics.set(declaration.topic, { declaration, declared: false });
  for (const [topic, declaration] of declarations) topics.set(topic, { declaration, declared: true });
  for (const card of cards) { const topic = cardTopic(card); if (!topics.has(topic)) topics.set(topic, { declaration: null, declared: false }); }
  const groups = new Map();
  for (const [topic, { declaration, declared }] of topics) {
    if (topic === 'plugin.input-hands.synthetic') continue;
    const source = pluginTopic(topic, plugins);
    if (source?.plugin.enabled === false) continue;
    const group = topic === 'core.cameras' || source?.declaration?.group === 'Capture' ? 'Capture' : source?.plugin.title || (topic.startsWith('app.') ? (declared ? appName || declaration?.group || 'App' : 'App') : declaration?.group || 'Unknown');
    const reason = source ? pluginReason(topic, { plugins, running, declared, values: values.get(topic) }) : (declared ? null : defaultReason(topic, { running, declared }));
    const entry = { topic, title: topic === 'core.cameras' ? 'Camera' : declaration?.title ?? topic, group, kind: declaration?.kind ?? null, checked: cards.some(card => cardTopic(card) === topic), available: declared && !reason, reason };
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(entry);
  }
  return [...groups].map(([group, entries]) => ({ group, entries: entries.sort((a, b) => a.title.localeCompare(b.title)) }))
    .sort((a, b) => {
      const priority = group => group === 'Performance' ? 0 : group === 'Capture' ? 1 : 2;
      return priority(a.group) - priority(b.group) || a.group.localeCompare(b.group);
    });
}

const h = (doc, tag, attrs = {}, ...children) => {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, ''); else if (v !== false && v !== undefined && v !== null) e.setAttribute(k, String(v));
  }
  for (const child of children) if (child) e.append(child);
  return e;
};

/**
 * The shared overlay options (Position, Bar position, Size, Opacity) and the overlay shortcut, drawn into `box`. Each
 * choice is saved as it is made, and a running app shows it at once. Returns dispose.
 * ids: the prefix of the controls' ids, so the Debug page and a dialog never share one.
 */
function overlayFields(box, { value, shortcut, ids = 'debug-overlay', saveOptions, saveShortcut, shortcutRecorder, positionPicker }) {
  const doc = box.ownerDocument;
  box.replaceChildren();
  const positionSlot = h(doc, 'span', { id: `${ids}-position` });
  const position = positionPicker(positionSlot, value, patch => void saveOptions(patch));
  box.append(h(doc, 'div', { class: 'ds-field-label' }, doc.createTextNode('Position'), positionSlot));
  for (const [key, label, choices, fallback] of [['toolbar', 'Bar position', TOOLBAR_EDGES, TOOLBAR_EDGES[0]], ['size', 'Size', ['small', 'medium', 'large']]]) {
    const input = h(doc, 'select', { id: `${ids}-${key}`, 'aria-label': label });
    for (const choice of choices) input.append(h(doc, 'option', { value: choice, text: choice[0].toUpperCase() + choice.slice(1) }));
    input.value = value[key] ?? fallback;
    input.addEventListener('change', () => void saveOptions({ [key]: input.value }));
    box.append(h(doc, 'label', { class: 'ds-field-label' }, doc.createTextNode(label), input));
  }
  const opacity = h(doc, 'input', { type: 'range', class: 'ds-range', 'data-ds-range-fill': true, id: `${ids}-opacity`, min: 0, max: 1, step: .01, 'aria-label': 'Background opacity' });
  opacity.value = value.opacity;
  const percent = h(doc, 'input', { type: 'number', id: `${ids}-opacity-percent`, min: 0, max: 100, step: 1, 'aria-label': 'Background opacity percent' });
  percent.value = Math.round(value.opacity * 100);
  opacity.addEventListener('input', () => { percent.value = Math.round(Number(opacity.value) * 100); });
  percent.addEventListener('input', () => { if (percent.value !== '' && percent.validity.valid) opacity.value = Number(percent.value) / 100; });
  const saveOpacity = event => { if (event.target === percent && percent.value !== '' && percent.validity.valid) opacity.value = Number(percent.value) / 100; if (percent.value !== '' && percent.validity.valid) void saveOptions({ opacity: Number(opacity.value) }); };
  opacity.addEventListener('change', saveOpacity); percent.addEventListener('change', saveOpacity);
  const recording = h(doc, 'button', { type: 'button', id: `${ids}-shortcut`, class: 'debug-shortcut-button', 'aria-label': 'Record overlay shortcut', 'data-no-tooltip': true });
  const hint = h(doc, 'p', { class: 'ds-help', role: 'status', text: 'Click the shortcut, then press keys. Escape cancels.' });
  const stopShortcut = shortcutRecorder(recording, { value: shortcut, onError: message => { hint.textContent = message; }, onCommit: async next => {
    await saveShortcut(next);
    hint.textContent = 'Shortcut saved.';
  } });
  box.append(h(doc, 'label', { class: 'ds-field-label' }, doc.createTextNode('Opacity'), h(doc, 'span', { class: 'debug-opacity-controls' }, percent, opacity)),
    h(doc, 'label', { class: 'ds-field-label' }, doc.createTextNode('Shortcut'), recording), hint);
  return () => { stopShortcut(); position.dispose(); };
}

/**
 * mountOverlaySettings(box, { fetch, notify, shortcutRecorder, positionPicker, ids }) -> { dispose }
 * The Debug page's Overlay settings on their own, for a dialog outside the page: the same fields, read and saved
 * through the same presets and shortcut requests. A save that meets a change made elsewhere shows the current options.
 */
export async function mountOverlaySettings(box, { fetch: request = globalThis.fetch, notify = () => {}, shortcutRecorder, positionPicker, ids = 'debug-overlay-dialog' } = {}) {
  let store = null, shortcut = null, disposed = false, stop = () => {}, saving = Promise.resolve();
  const api = async (method, url, body) => {
    const response = await request(url, { method, cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(value.error || `${response.status}`), { status: response.status });
    return value;
  };
  const load = async () => {
    [store, shortcut] = await Promise.all([api('GET', '/api/debug/presets'), api('GET', '/api/debug/shortcut')]);
    if (disposed) return;
    stop();
    stop = overlayFields(box, { value: overlayDefaults(store.document), shortcut: shortcut.shortcut, ids, saveOptions, saveShortcut, shortcutRecorder, positionPicker });
  };
  const saveOptions = patch => saving = saving.then(async () => {
    try { store = await api('PUT', '/api/debug/presets', { revision: store.revision, document: setOverlay(store.document, null, { ...overlayDefaults(store.document), ...patch }) }); }
    catch (error) { notify(error.status === 409 ? error.message || 'Overlay options changed elsewhere; showing the current ones.' : `Could not save overlay options: ${error.message}`, 'warn'); await load().catch(() => {}); }
  });
  const saveShortcut = async next => { shortcut = await api('PUT', '/api/debug/shortcut', { shortcut: next, revision: shortcut.revision }); };
  await load();
  return { dispose() { disposed = true; stop(); } };
}

/**
 * mountDebugBoard(root, { fetch, notify(message, tone), itemsDialog }) -> dispose
 * root: an element containing the page skeleton (#debug-board, #debug-library, #debug-presets).
 * itemsDialog({ title, items: [{ key, label }], hidden: keys, onChange(hiddenKeys) }) opens the dialog where a widget's
 * items are chosen; without it the Widgets rows have no gear.
 */
export async function mountDebugBoard(root, { fetch: request = globalThis.fetch, notify = () => {}, events = null, presetMenu, shortcutRecorder, positionPicker, itemsDialog = null } = {}) {
  const doc = root.ownerDocument;
  const cardsLib = await loadCards();
  const client = createDebugClient();
  const board = root.querySelector('#debug-board'), library = root.querySelector('#debug-library'), presetsBox = root.querySelector('#debug-presets');
  let store = null, active = null, run = null, mounted = [], widthCleanups = [], dragged = null, incoming = null, disposed = false, saving = Promise.resolve();
  const activeKey = 'xrb.debug.activePreset';
  let shortcut = 'Ctrl+KeyD', shortcutRevision = null, stopOverlay = () => {};
  const overlayBox = root.querySelector('#debug-overlay');
  const tabIds = ['library', 'overlay'];
  const tabs = tabIds.map(id => root.querySelector(`#debug-${id}-tab`));
  const chooseTab = (index) => tabs.forEach((tab, i) => {
    if (!tab) return;
    tab.setAttribute('aria-selected', String(i === index)); tab.tabIndex = i === index ? 0 : -1;
    root.querySelector(`#debug-${tabIds[i]}`).hidden = i !== index;
  });
  tabs.forEach((tab, index) => {
    tab?.addEventListener('click', () => chooseTab(index));
    tab?.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      chooseTab(next); tabs[next]?.focus();
    });
  });

  async function api(method, url, body) {
    const response = await request(url, { method, cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(value.error || `${response.status}`), { status: response.status });
    return value;
  }
  let sourcesRevision = 0;
  async function loadSources() {
    const revision = ++sourcesRevision, sources = await api('GET', '/api/debug/topics');
    if (disposed || revision !== sourcesRevision) return;
    client.setPlugins(sources.plugins);
    if (store && active) renderLibrary();
  }
  async function load() {
    store = await api('GET', '/api/debug/presets');
    await loadSources();
    if (store.problem) notify(store.problem, 'warn');
    let saved = null; try { saved = localStorage.getItem(activeKey); } catch { /* storage may be unavailable */ }
    const wanted = active ?? saved;
    active = wanted === CUSTOM && store.document.custom ? CUSTOM : store.document.presets.find(p => p.id === wanted)?.id ?? store.document.defaultPreset ?? CUSTOM;
    render();
  }
  /** Saves a new document; a concurrent change elsewhere reloads instead of overwriting it. */
  function save(document, redraw = true) {
    saving = saving.then(async () => {
      try { store = await api('PUT', '/api/debug/presets', { revision: store.revision, document: typeof document === 'function' ? document(store.document) : document }); }
      catch (error) { notify(error.status === 409 ? error.message || 'Presets changed elsewhere; showing the current presets.' : `Could not save presets: ${error.message}`, 'warn'); await load().catch(() => {}); return; }
      keepShown();
      if (redraw) render();
    });
    return saving;
  }
  /** The built-in presets shown before anything was stored get their own ids with the first save. */
  const keepShown = () => { if (Object.hasOwn(store.ids ?? {}, active)) { active = store.ids[active]; try { localStorage.setItem(activeKey, active); } catch { /* ignore */ } } };
  /** A new preset is made by the store, which alone issues ids; returns it. */
  const create = async (request) => { store = await api('POST', '/api/debug/presets/create', { revision: store.revision, ...request }); return store.createdId; };
  // Custom is always there: with no saved preset, it is what the board shows and edits.
  const preset = () => active === CUSTOM ? (store.document.custom || !store.document.presets.length ? { id: CUSTOM, name: 'Custom', cards: [], ...store.document.custom } : null) : store.document.presets.find(p => p.id === active);
  const fallback = () => store.document.defaultPreset ?? CUSTOM;
  /**
   * Every board edit lands in the custom values: the first one while a preset is in use copies that preset there and
   * drops its check, so a saved preset only changes through Save preset.
   */
  const editActive = (fn, redraw = true) => {
    const id = active, forked = id !== CUSTOM;
    if (forked) { active = CUSTOM; try { localStorage.setItem(activeKey, CUSTOM); } catch { /* ignore */ } }
    const saved = save(document => fn(forked ? forkCustom(document, id) : document), redraw);
    // A width or camera edit keeps the mounted widgets (live charts keep their history): forking a preset into the
    // custom values only changes what the presets menu shows.
    return forked && !redraw ? saved.then(() => { if (!disposed && store && active === CUSTOM) { root.dataset.debugPreset = active; renderPresets(); } }) : saved;
  };
  const editCards = (fn) => editActive(document => setCards(document, CUSTOM, fn(document.custom.cards)));
  const paletteOver = event => { if (incoming) { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'; } };
  const paletteDrop = event => { if (!incoming) return; event.preventDefault(); const topic = incoming; incoming = null; clearDrop(); void editCards(cards => addWidget(cards, topic)); };
  board.addEventListener('dragover', paletteOver); board.addEventListener('drop', paletteDrop);
  const select = (id) => { active = id; try { localStorage.setItem(activeKey, id); } catch { /* ignore */ } render(); };

  const clearDrop = () => board.querySelectorAll('[data-drop-slot]').forEach(element => { delete element.dataset.dropSlot; });
  function mountWidthControl(card, presetId, instanceId) {
    const element = card.element;
    const button = h(doc, 'button', { type: 'button', class: 'ds-icon-button ds-corner-resize debug-size-handle', 'data-no-tooltip': true });
    let pointer = null, suppressClick = false;
    const paint = width => {
      card.setWidth(width);
      button.setAttribute('aria-label', width === 'fill' ? 'Use one block' : 'Use two blocks');
      button.setAttribute('aria-pressed', String(width === 'fill'));
    };
    const persist = width => {
      const restoreFocus = doc.activeElement === button;
      void editActive(document => setWidth(document, CUSTOM, instanceId, width), false).then(() => {
        if (restoreFocus) board.querySelector(`[data-instance="${instanceId}"] .debug-size-handle`)?.focus({ preventScroll: true });
      });
    };
    const detachPointer = () => { doc.removeEventListener('pointermove', pointerMove, true); doc.removeEventListener('pointerup', pointerUp, true); doc.removeEventListener('pointercancel', cancel, true); };
    const cancel = () => {
      if (!pointer) return;
      detachPointer();
      const state = pointer; pointer = null; paint(state.initial); element.draggable = true;
      if (button.hasPointerCapture(state.id)) button.releasePointerCapture(state.id);
      doc.body.classList.remove('debug-widget-resizing');
    };
    button.addEventListener('click', event => {
      if (suppressClick && event.detail !== 0) { suppressClick = false; return; }
      suppressClick = false; const width = element.dataset.width === 'fill' ? 'block' : 'fill'; paint(width); persist(width);
    });
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0 || pointer) return;
      event.preventDefault(); event.stopPropagation(); button.focus({ preventScroll: true });
      pointer = { id: event.pointerId, x: event.clientX, initial: element.dataset.width, moved: false };
      element.draggable = false; doc.body.classList.add('debug-widget-resizing'); button.setPointerCapture(event.pointerId);
      doc.addEventListener('pointermove', pointerMove, true); doc.addEventListener('pointerup', pointerUp, true); doc.addEventListener('pointercancel', cancel, true);
    });
    const pointerMove = event => {
      if (!pointer || pointer.id !== event.pointerId) return;
      const delta = event.clientX - pointer.x;
      if (Math.abs(delta) > 6) pointer.moved = true;
      paint(pointer.initial === 'fill' ? delta < -24 ? 'block' : 'fill' : delta > 24 ? 'fill' : 'block');
    };
    const pointerUp = event => {
      if (!pointer || pointer.id !== event.pointerId) return;
      detachPointer();
      const state = pointer, width = element.dataset.width; pointer = null; element.draggable = true;
      doc.body.classList.remove('debug-widget-resizing'); if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
      if (state.moved) { suppressClick = true; if (width !== state.initial) persist(width); }
    };
    button.addEventListener('pointercancel', cancel); button.addEventListener('lostpointercapture', cancel);
    button.addEventListener('keydown', event => {
      if (event.key === 'Escape' && pointer) { event.preventDefault(); cancel(); }
      else if (!pointer && ['Enter', ' '].includes(event.key)) { event.preventDefault(); button.click(); }
    });
    paint(element.dataset.width); element.appendChild(button); return cancel;
  }
  function renderBoard() {
    for (const cleanup of widthCleanups) cleanup(); widthCleanups = [];
    for (const card of mounted) card.dispose();
    mounted = [];
    board.replaceChildren();
    const cards = preset()?.cards ?? [];
    if (!cards.length) board.append(h(doc, 'p', { class: 'empty-note debug-board-empty', text: 'Drag widgets here.' }));
    for (const instance of cards) {
      const topic = cardTopic(instance), id = cardKey(instance), configuredPreset = active;
      const card = cardsLib.mountTopicCard(board, topic, { client, running: () => !!run, instanceId: id, width: typeof instance === 'string' ? 'block' : instance.width, cameraSettings: typeof instance === 'string' ? preset().camera : instance.camera, hide: preset().hidden?.[topic] ?? [],
        configureCamera: camera => editActive(document => setCamera(document, CUSTOM, id, camera), false) });
      card.element.draggable = true;
      card.element.addEventListener('dragstart', (e) => { if (e.target.closest('button,select,input') && !e.target.closest('.debug-drag-handle')) { e.preventDefault(); return; } dragged = id; clearDrop(); e.dataTransfer?.setData('text/plain', id); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; card.element.classList.add('dragging'); });
      card.element.addEventListener('dragend', () => { dragged = null; clearDrop(); card.element.classList.remove('dragging'); });
      card.element.addEventListener('dragover', (e) => { if (incoming || dragged && dragged !== id) { e.preventDefault(); clearDrop(); card.element.dataset.dropSlot = ''; if (e.dataTransfer) e.dataTransfer.dropEffect = incoming ? 'copy' : 'move'; } });
      card.element.addEventListener('dragleave', (e) => { if (!card.element.contains(e.relatedTarget)) delete card.element.dataset.dropSlot; });
      card.element.addEventListener('drop', (e) => {
        e.preventDefault(); e.stopPropagation();
        const moved = dragged, added = incoming; dragged = null; incoming = null; clearDrop();
        if (added) void editCards(cards => addWidget(cards, added, cards.findIndex(item => cardKey(item) === id)));
        else if (moved && moved !== id) void editCards(cards => moveCard(cards, moved, id));
      });
      card.element.append(h(doc, 'button', { type: 'button', class: 'ds-icon-button ds-drag-handle debug-drag-handle', 'aria-label': `Move ${card.element.querySelector('.app-debug-card-title').textContent}; use arrow keys`, 'data-no-tooltip': true, 'data-app-icon': 'grip', onkeydown: event => {
        const direction = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
        if (!direction) return;
        event.preventDefault();
        const cards = preset().cards, from = cards.findIndex(item => cardKey(item) === id), to = from + direction;
        if (to < 0 || to >= cards.length) return;
        void editCards(items => moveCard(items, id, cardKey(cards[to]))).then(() => board.querySelector(`[data-instance="${id}"] .debug-drag-handle`)?.focus({ preventScroll: true }));
      } }));
      card.tools.append(h(doc, 'button', { type: 'button', class: 'ds-icon-button debug-remove', 'aria-label': `Remove ${topic}`, 'data-no-tooltip': true, 'data-app-icon': 'close', onclick: () => void editCards(cards => removeCard(cards, id)) }));
      widthCleanups.push(mountWidthControl(card, configuredPreset, id));
      mounted.push(card);
    }
  }
  /** The declaration a widget's items come from: the running app's, else its plugin's or core's. */
  const declarationOf = topic => client.declarations.get(topic) ?? pluginTopic(topic, client.plugins)?.declaration ?? CORE_TOPICS[topic] ?? null;
  /** The gear on a Widgets row: which of the widget's items its cards show, saved with the template like other edits. */
  function chooseItems(entry) {
    const items = widgetItems(entry.topic, declarationOf(entry.topic)), current = preset()?.hidden?.[entry.topic] ?? [];
    // Items this declaration does not list (such as a running app's extra Session rows) stay as they were chosen.
    const unlisted = current.filter(key => !items.some(item => item.key === key));
    itemsDialog({ title: entry.title, items, hidden: current.filter(key => !unlisted.includes(key)), onChange: keys => {
      const hidden = [...unlisted, ...keys];
      for (const card of mounted) if (card.topic === entry.topic) card.setHide(hidden);
      void editActive(document => setHidden(document, CUSTOM, entry.topic, hidden), false);
    } });
  }
  function renderLibrary() {
    library.replaceChildren();
    // A running app changes nothing here: the list keeps the groups and rows it has while stopped, and they still add widgets.
    for (const group of libraryGroups({ plugins: client.plugins, cards: preset()?.cards ?? [] })) {
      const list = h(doc, 'div', { class: 'debug-library-group' }, h(doc, 'h2', { text: group.group }));
      for (const entry of group.entries) {
        const item = h(doc, 'button', { type: 'button', draggable: 'true', class: `debug-library-entry debug-widget-item${entry.available ? '' : ' unavailable'}`, 'data-topic': entry.topic, 'aria-label': `Add ${entry.title}`, 'data-no-tooltip': true, onclick: () => void editCards(cards => addWidget(cards, entry.topic)) },
          h(doc, 'span', { 'data-app-icon': 'grip', 'aria-hidden': 'true' }), h(doc, 'span', { text: entry.title }),
          entry.reason && entry.reason !== 'No app is running.' ? h(doc, 'span', { class: 'ds-help debug-library-reason', text: entry.reason }) : null);
        item.addEventListener('dragstart', event => { incoming = entry.topic; dragged = null; event.dataTransfer?.setData('text/plain', entry.topic); if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'; });
        item.addEventListener('dragend', () => { incoming = null; clearDrop(); });
        const gear = itemsDialog && widgetItems(entry.topic, declarationOf(entry.topic)).length
          ? h(doc, 'button', { type: 'button', class: 'ds-icon-button debug-widget-items-button', 'data-app-icon': 'settings', 'aria-label': `${entry.title} items`, 'aria-haspopup': 'dialog', 'data-no-tooltip': true, onclick: () => chooseItems(entry) })
          : null;
        list.append(h(doc, 'div', { class: 'debug-library-row', 'data-topic': entry.topic }, item, gear));
      }
      library.append(list);
    }
  }
  const menuState = () => ({ presets: store.document.presets, selected: active, revision: store.revision });
  const presetUI = presetMenu(presetsBox, {
    classPrefix: 'debug', noun: 'Debug', confirmDelete: true, maxName: 60, bound: true,
    onError: error => notify(error.message, 'warn'),
    load: async () => {
      const next = await api('GET', '/api/debug/presets');
      const changed = JSON.stringify(next.document) !== JSON.stringify(store.document);
      store = next;
      if (!preset()) active = fallback();
      if (changed) render();
      return menuState();
    },
    mutate: async (operation, args, shown) => {
      await saving;
      if (operation === 'select') select(args.id);
      else if (operation === 'rename') await save(renamePreset(store.document, args.id, args.name));
      else if (operation === 'reorder') {
        if (shown.revision !== store.revision) throw new Error('Debug presets changed elsewhere; reload and try again.');
        await save(reorderPreset(store.document, args.id, args.index), false);
      }
      else if (operation === 'save') {
        if (args.id) { const result = savePresetFrom(store.document, active, args); active = result.id; await save(result.document); select(active); }
        else select(await create({ action: 'save', source: active, name: args.name }));
      }
      else if (operation === 'delete') {
        // Deleting the preset in use keeps what the board shows: its values become Custom.
        const inUse = active === args.id, next = deletePreset(inUse ? forkCustom(store.document, args.id) : store.document, args.id);
        if (inUse) active = CUSTOM;
        await save(next); select(active);
      } else {
        select(await create(operation === 'duplicate' ? { action: 'duplicate', source: args.id, name: args.name } : { action: 'add', name: args.name }));
      }
      return menuState();
    },
    reset: async () => {
      await saving;
      store = await api('POST', '/api/debug/presets/reset', { revision: store.revision });
      keepShown();
      if (!preset()) active = fallback();
      select(active);
    },
  });
  function renderPresets() { presetUI.refresh(menuState()); }
  function renderOverlay() {
    if (!overlayBox) return;
    stopOverlay();
    stopOverlay = overlayFields(overlayBox, { value: overlayDefaults(store.document), shortcut, shortcutRecorder, positionPicker,
      saveOptions: patch => save(document => setOverlay(document, active, { ...overlayDefaults(document), ...patch }), false),
      saveShortcut: async next => { const saved = await api('PUT', '/api/debug/shortcut', { shortcut: next, revision: shortcutRevision }); shortcut = saved.shortcut; shortcutRevision = saved.revision; } });
  }
  function render() {
    if (disposed || !store) return;
    if (!preset()) active = fallback();
    root.dataset.debugPreset = active;
    renderPresets(); renderBoard(); renderLibrary(); renderOverlay();
  }
  const stopDeclarations = client.onDeclarations(() => { if (store) renderLibrary(); });
  const follow = (r) => {
    const live = r && r.phase === 'running' && r.channelUrl ? r : null;
    const changed = (live?.channelUrl ?? null) !== (run?.channelUrl ?? null);
    run = live ? { channelUrl: live.channelUrl, name: live.projectName ?? live.projectId } : null;
    client.connect(run?.channelUrl ?? null);
    client.setPaused(!!live?.paused);
    if (changed && store) renderLibrary();
  };
  const onRun = (e) => follow(JSON.parse(e.data));
  const onPlugins = () => { void loadSources().catch(error => { if (!disposed) notify(`Could not refresh the widget library: ${error.message}`, 'warn'); }); };
  // A page the browser loaded out of sight opens its own stream only once shown, so it holds no connection and follows no run before.
  let source = events;
  const listen = () => { source.addEventListener('run', onRun); source.addEventListener('plugins-changed', onPlugins); };
  if (source) listen();
  else if (doc.prerendering) doc.addEventListener('prerenderingchange', () => { if (disposed) return; source = new EventSource('/api/events'); listen(); }, { once: true });
  else { source = new EventSource('/api/events'); listen(); }
  doc.defaultView?.addEventListener('focus', onPlugins);
  const status = await api('GET', '/api/debug');
  shortcut = status.shortcut ?? shortcut;
  const savedShortcut = await api('GET', '/api/debug/shortcut').catch(() => null);
  if (savedShortcut) { shortcut = savedShortcut.shortcut; shortcutRevision = savedShortcut.revision; }
  await load();
  return () => {
    disposed = true;
    board.removeEventListener('dragover', paletteOver); board.removeEventListener('drop', paletteDrop);
    source?.removeEventListener('run', onRun);
    source?.removeEventListener('plugins-changed', onPlugins);
    doc.defaultView?.removeEventListener('focus', onPlugins);
    if (!events) source?.close();
    stopDeclarations(); presetUI.dispose(); stopOverlay();
    for (const cleanup of widthCleanups) cleanup();
    for (const card of mounted) card.dispose();
    client.close();
  };
}
