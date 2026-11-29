// The Debug page's board: the active preset's cards with remove and drag reordering, the library of available
// cards grouped by source, and the presets menu. Every board edit saves into the active preset in the workspace
// (PUT /api/debug/presets). Mounted by the core /debug/ page; the card library and the topic client stay
// separate modules so the app page card and the later overlay can use them without the board.
import { CORE_TOPICS, defaultReason, loadCards } from './cards.mjs';
import { createDebugClient } from './client.mjs';
import { pluginTopic, pluginReason } from './topic-sources.mjs';
import { addCard, addPreset, deletePreset, duplicatePreset, moveCard, removeCard, renamePreset, setCards, setDefaultPreset, setOverlay } from './presets.mjs';

/**
 * The library: every known topic (core topics, the running app's declarations and topics the preset lists),
 * grouped by source, each with whether it is on the board and why it shows no live data.
 */
export function libraryGroups({ declarations = new Map(), values = new Map(), plugins = [], running = false, cards = [], appName = null }) {
  const topics = new Map();
  for (const [topic, declaration] of Object.entries(CORE_TOPICS)) topics.set(topic, { declaration, declared: false });
  for (const plugin of plugins) for (const declaration of plugin.topics) topics.set(declaration.topic, { declaration, declared: false });
  for (const [topic, declaration] of declarations) topics.set(topic, { declaration, declared: true });
  for (const topic of cards) if (!topics.has(topic)) topics.set(topic, { declaration: null, declared: false });
  const groups = new Map();
  for (const [topic, { declaration, declared }] of topics) {
    const source = pluginTopic(topic, plugins);
    if (source?.plugin.enabled === false) continue;
    const group = source?.plugin.title || (topic.startsWith('app.') ? (declared ? appName || declaration?.group || 'App' : 'App') : declaration?.group || 'Unknown');
    const reason = source ? pluginReason(topic, { plugins, running, declared, values: values.get(topic) }) : (declared ? null : defaultReason(topic, { running, declared }));
    const entry = { topic, title: declaration?.title ?? topic, group, kind: declaration?.kind ?? null, checked: cards.includes(topic), available: declared && !reason, reason };
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(entry);
  }
  return [...groups].map(([group, entries]) => ({ group, entries: entries.sort((a, b) => a.title.localeCompare(b.title)) }))
    .sort((a, b) => a.group.localeCompare(b.group));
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
 * mountDebugBoard(root, { fetch, notify(message, tone) }) -> dispose
 * root: an element containing the page skeleton (#debug-board, #debug-library, #debug-presets).
 */
export async function mountDebugBoard(root, { fetch: request = globalThis.fetch, notify = () => {}, events = null } = {}) {
  const doc = root.ownerDocument;
  const cardsLib = await loadCards();
  const client = createDebugClient();
  const board = root.querySelector('#debug-board'), library = root.querySelector('#debug-library'), presetsBox = root.querySelector('#debug-presets');
  let store = null, active = null, run = null, mounted = [], dragged = null, disposed = false, saving = Promise.resolve();
  const activeKey = 'xrb.debug.activePreset';
  let shortcut = 'Ctrl+KeyD';
  const overlayBox = root.querySelector('#debug-overlay');
  const tabIds = ['presets', 'library', 'overlay'];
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
    active = store.document.presets.find(p => p.id === (active ?? saved))?.id ?? store.document.defaultPreset;
    render();
  }
  /** Saves a new document; a concurrent change elsewhere reloads instead of overwriting it. */
  function save(document) {
    saving = saving.then(async () => {
      try { store = await api('PUT', '/api/debug/presets', { revision: store.revision, document }); }
      catch (error) { notify(error.status === 409 ? 'Presets changed elsewhere; showing the current presets.' : `Could not save presets: ${error.message}`, 'warn'); await load().catch(() => {}); return; }
      render();
    });
    return saving;
  }
  const preset = () => store.document.presets.find(p => p.id === active);
  const editCards = (fn) => save(setCards(store.document, active, fn(preset().cards)));
  const select = (id) => { active = id; try { localStorage.setItem(activeKey, id); } catch { /* ignore */ } render(); };

  const clearDrop = () => board.querySelectorAll('[data-drop-edge]').forEach(element => { delete element.dataset.dropEdge; });
  const dropEdge = (element, event) => {
    const r = element.getBoundingClientRect(), x = (event.clientX - r.left) / r.width, y = (event.clientY - r.top) / r.height;
    const columns = doc.defaultView?.getComputedStyle(board).gridTemplateColumns.split(' ').length ?? 1;
    return columns === 1 || Math.min(y, 1 - y) < Math.min(x, 1 - x) ? (y < .5 ? 'top' : 'bottom') : (x < .5 ? 'left' : 'right');
  };
  function renderBoard() {
    for (const card of mounted) card.dispose();
    mounted = [];
    board.replaceChildren();
    const cards = preset()?.cards ?? [];
    if (!cards.length) board.append(h(doc, 'p', { class: 'xrb-help debug-board-empty', text: 'No cards. Tick cards in the library to add them.' }));
    for (const topic of cards) {
      const card = cardsLib.mountTopicCard(board, topic, { client, running: () => !!run });
      card.element.draggable = true;
      card.element.addEventListener('dragstart', (e) => { dragged = topic; clearDrop(); e.dataTransfer?.setData('text/plain', topic); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; card.element.classList.add('dragging'); });
      card.element.addEventListener('dragend', () => { dragged = null; clearDrop(); card.element.classList.remove('dragging'); });
      card.element.addEventListener('dragover', (e) => { if (dragged && dragged !== topic) { e.preventDefault(); const edge = dropEdge(card.element, e); clearDrop(); card.element.dataset.dropEdge = edge; if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'; } });
      card.element.addEventListener('dragleave', (e) => { if (!card.element.contains(e.relatedTarget)) delete card.element.dataset.dropEdge; });
      card.element.addEventListener('drop', (e) => {
        e.preventDefault();
        const moved = dragged, edge = dropEdge(card.element, e); dragged = null; clearDrop();
        if (moved && moved !== topic) void editCards(cards => moveCard(cards, moved, topic, ['top', 'left'].includes(edge) ? 'before' : 'after'));
      });
      card.element.append(h(doc, 'button', { type: 'button', class: 'xrb-icon-button debug-drag-handle', 'aria-label': `Move ${card.element.querySelector('.app-debug-card-title').textContent}; use arrow keys`, 'data-no-tooltip': true, 'data-app-icon': 'grip', onkeydown: event => {
        const direction = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
        if (!direction) return;
        event.preventDefault();
        const cards = preset().cards, from = cards.indexOf(topic), to = from + direction;
        if (to < 0 || to >= cards.length) return;
        void editCards(items => moveCard(items, topic, cards[to])).then(() => board.querySelector(`[data-topic="${topic}"] .debug-drag-handle`)?.focus({ preventScroll: true }));
      } }));
      card.tools.append(h(doc, 'button', { type: 'button', class: 'xrb-icon-button debug-remove', 'aria-label': `Remove ${topic}`, 'data-no-tooltip': true, 'data-app-icon': 'close', onclick: () => void editCards(cards => removeCard(cards, topic)) }));
      mounted.push(card);
    }
  }
  function renderLibrary() {
    library.replaceChildren();
    for (const group of libraryGroups({ declarations: client.declarations, values: client.values, plugins: client.plugins, running: !!run, appName: run?.name, cards: preset()?.cards ?? [] })) {
      const list = h(doc, 'div', { class: 'debug-library-group' }, h(doc, 'h3', { class: 'xrb-section-label', text: group.group }));
      for (const entry of group.entries) {
        const box = h(doc, 'input', { type: 'checkbox', 'data-topic': entry.topic });
        box.checked = entry.checked;
        box.addEventListener('change', () => void editCards(cards => box.checked ? addCard(cards, entry.topic) : removeCard(cards, entry.topic)));
        list.append(h(doc, 'label', { class: `toggle debug-library-entry${entry.available ? '' : ' unavailable'}` }, box, doc.createTextNode(` ${entry.title}`),
          entry.reason && entry.reason !== 'No app is running.' ? h(doc, 'span', { class: 'xrb-help debug-library-reason', text: entry.reason }) : null));
      }
      library.append(list);
    }
  }
  function renderPresets() {
    presetsBox.replaceChildren();
    const doc0 = store.document;
    const selectBox = h(doc, 'select', { id: 'debug-preset', 'aria-label': 'Preset' });
    for (const p of doc0.presets) selectBox.append(h(doc, 'option', { value: p.id, text: p.id === doc0.defaultPreset ? `${p.name} (default)` : p.name }));
    selectBox.value = active;
    selectBox.addEventListener('change', () => select(selectBox.value));
    const name = h(doc, 'input', { id: 'debug-preset-name', maxlength: 60, 'aria-label': 'Preset name' });
    name.value = preset()?.name ?? '';
    const guard = (fn) => async () => { try { await fn(); } catch (error) { notify(error.message, 'warn'); } };
    let confirmDelete = false;
    const del = h(doc, 'button', { type: 'button', id: 'debug-preset-delete', text: 'Delete', disabled: doc0.presets.length <= 1 });
    del.addEventListener('click', guard(async () => {
      if (!confirmDelete) { confirmDelete = true; del.textContent = 'Confirm delete'; del.classList.add('danger'); return; }
      const next = deletePreset(store.document, active); active = next.defaultPreset; await save(next);
    }));
    presetsBox.append(
      h(doc, 'label', { class: 'xrb-field-label' }, doc.createTextNode('Preset'), selectBox),
      h(doc, 'label', { class: 'xrb-field-label' }, doc.createTextNode('Name'), name),
      h(doc, 'div', { class: 'xrb-button-row debug-preset-actions' },
        h(doc, 'button', { type: 'button', id: 'debug-preset-rename', text: 'Rename', onclick: guard(() => save(renamePreset(store.document, active, name.value))) }),
        h(doc, 'button', { type: 'button', id: 'debug-preset-add', text: 'Add', onclick: guard(async () => { const r = addPreset(store.document, 'New preset'); active = r.id; await save(r.document); }) }),
        h(doc, 'button', { type: 'button', id: 'debug-preset-duplicate', text: 'Duplicate', onclick: guard(async () => { const r = duplicatePreset(store.document, active); active = r.id; await save(r.document); }) }),
        del),
      h(doc, 'div', { class: 'xrb-button-row debug-preset-actions' },
        h(doc, 'button', { type: 'button', id: 'debug-preset-default', text: 'Set as default', disabled: active === doc0.defaultPreset, onclick: guard(() => save(setDefaultPreset(store.document, active))) }),
        h(doc, 'button', { type: 'button', id: 'debug-preset-reset', text: 'Reset to defaults', 'data-tooltip': 'Restore Performance, Cameras and Everything; your presets stay.', onclick: guard(async () => {
          store = await api('POST', '/api/debug/presets/reset', { revision: store.revision });
          if (!store.document.presets.some(p => p.id === active)) active = store.document.defaultPreset;
          render();
        }) })));
  }
  function renderOverlay() {
    if (!overlayBox) return;
    overlayBox.replaceChildren();
    const value = preset().overlay;
    for (const [key, label, choices] of [['position', 'Position', ['top', 'bottom', 'left', 'right', 'fill']], ['size', 'Size', ['small', 'medium', 'large']]]) {
      const input = h(doc, 'select', { id: `debug-overlay-${key}`, 'aria-label': label });
      for (const choice of choices) input.append(h(doc, 'option', { value: choice, text: choice[0].toUpperCase() + choice.slice(1) }));
      input.value = value[key];
      input.addEventListener('change', () => void save(setOverlay(store.document, active, { ...preset().overlay, [key]: input.value })));
      overlayBox.append(h(doc, 'label', { class: 'xrb-field-label' }, doc.createTextNode(label), input));
    }
    const opacity = h(doc, 'input', { type: 'range', id: 'debug-overlay-opacity', min: 0, max: 1, step: .05, 'aria-label': 'Background opacity' });
    opacity.value = value.opacity;
    opacity.addEventListener('change', () => void save(setOverlay(store.document, active, { ...preset().overlay, opacity: Number(opacity.value) })));
    overlayBox.append(h(doc, 'label', { class: 'xrb-field-label' }, doc.createTextNode('Background opacity'), opacity),
      h(doc, 'p', { class: 'xrb-help', text: `Shortcut: ${shortcut}. Change it in Settings → Debug. Applies on the next app start.` }));
  }
  function render() {
    if (disposed || !store) return;
    if (!preset()) active = store.document.defaultPreset;
    root.dataset.debugPreset = active;
    renderPresets(); renderBoard(); renderLibrary(); renderOverlay();
  }
  const stopDeclarations = client.onDeclarations(() => { if (store) renderLibrary(); });
  const follow = (r) => {
    const live = r && r.phase === 'running' && r.channelUrl ? r : null;
    const changed = (live?.channelUrl ?? null) !== (run?.channelUrl ?? null);
    run = live ? { channelUrl: live.channelUrl, name: live.projectName ?? live.projectId } : null;
    client.connect(run?.channelUrl ?? null);
    if (changed && store) renderLibrary();
  };
  const source = events ?? new EventSource('/api/events');
  const onRun = (e) => follow(JSON.parse(e.data));
  source.addEventListener('run', onRun);
  const onPlugins = () => { void loadSources().catch(error => { if (!disposed) notify(`Could not refresh the widget library: ${error.message}`, 'warn'); }); };
  source.addEventListener('plugins-changed', onPlugins);
  doc.defaultView?.addEventListener('focus', onPlugins);
  const status = await api('GET', '/api/debug');
  shortcut = status.shortcut ?? shortcut;
  await load();
  return () => {
    disposed = true;
    source.removeEventListener('run', onRun);
    source.removeEventListener('plugins-changed', onPlugins);
    doc.defaultView?.removeEventListener('focus', onPlugins);
    if (!events) source.close();
    stopDeclarations();
    for (const card of mounted) card.dispose();
    client.close();
  };
}
