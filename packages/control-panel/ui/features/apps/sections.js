// Apps page script: sections.
import { clearDropMarks, dragMarks, markDrag } from './drag-marks.ts';
import { ApiError } from '../../shared/panel-api-error.js';
import { toast } from '../../design-system/enhancers/toast.js';
import { $, state } from './core.js';
import { inventoryDragId, renderProjects } from './projects-list.js';
import { action, api, ask } from './api.js';
import { loadProjects } from './loading.js';
import { closeMenu, placeMenu } from './menus.js';



// ---- sections: create, rename, delete, drag projects between them --------------------------

export function revealSection(index) {
  const section = $(`#projects .sec[data-sec="${index}"]`);
  if (!section) return;
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
  section.scrollIntoView({ block: 'nearest' });
}

export function saveLayout(change, revealIndex, refusedTitle = 'Not saved') {
  const queued = layoutSavesPending > 0;
  const show = (fresh) => {
    const layout = typeof change === 'function' ? change(cloneLayout()) : fresh ? { ...change, revision: state.layout.revision } : change;
    state.layout = layout;
    renderProjects();
    return layout;
  };
  const optimistic = show(false);
  if (revealIndex !== undefined) revealSection(revealIndex);
  layoutSavesPending++;
  const run = layoutSaves.then(async () => {
    // Replay the captured drop on the preceding reload, never submit whichever layout is on screen.
    try { await api('PUT', '/api/layout', queued ? show(true) : optimistic); }
    catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      console.error(error);
      toast({ id: 'layout-refused', title: refusedTitle, message: error.message, tone: 'err', timeoutMs: 15000 });
    }
    finally { await loadProjects(); }
  }).finally(() => { layoutSavesPending--; });
  layoutSaves = run.catch(() => {});
  return run;
}


export const cloneLayout = () => ({ revision: state.layout.revision, sections: state.layout.sections.map((s) => ({ name: s.name, items: [...s.items] })), colors: { ...(state.layout.colors ?? {}) }, platformOrder: [...(state.layout.platformOrder ?? [])], platformOrders: structuredClone(state.layout.platformOrders ?? {}), ...(state.layout.platformSlots ? { platformSlots: [...state.layout.platformSlots] } : {}) });

export const visibleSectionIndices = () => [...$('#projects').querySelectorAll('.sec')].map((sec) => Number(sec.dataset.sec)).filter((index) => index >= 0);

/** Project id as stored in the layout: archived projects keep their live id there. */
const layoutId = (id) => id.replace(/^archive\//, '');


/** Inline name editing in a section heading (or a new heading); resolves to the name or null. */
function editName(container, index, value) {
  return new Promise((resolve) => {
    const reference = container.querySelector('.sec-name');
    const font = getComputedStyle(reference);
    state.renaming = true;  // live updates must not re-render the list meanwhile
    state.sectionNameEdit = { index, edit: { value, label: 'Section name', anchorLeft: reference.getBoundingClientRect().left,
      fontSize: font.fontSize, fontFamily: font.fontFamily, lineHeight: font.lineHeight, letterSpacing: font.letterSpacing,
      onFinish: (save, name) => { state.renaming = false; state.sectionNameEdit = null; resolve(save ? name || null : null); } } };
    renderProjects(true);
  });
}


const sectionNameTaken = (name, except = -1) => state.layout.sections.some((s, i) => i !== except && s.name.toLowerCase() === name.toLowerCase());


export async function renameSection(index, e) {
  const h = e.currentTarget;
  if (state.renaming) return;
  if (index < 0) {
    // Naming "Unsorted" turns it into a real section holding the projects it shows now.
    const name = (await editName(h, index, ''))?.toLowerCase();  // section folders are lower case
    if (!name || sectionNameTaken(name)) { if (name) await ask({ title: 'Section exists', message: `There is already a section named "${name}".`, cancel: null }); return renderProjects(); }
    const placed = new Set(state.layout.sections.flatMap((s) => s.items));
    const l = cloneLayout();
    l.sections.push({ name, items: state.projects.map((p) => p.id).filter((id) => !placed.has(id)) });
    return saveLayout(l);
  }
  const name = (await editName(h, index, state.layout.sections[index].name))?.toLowerCase();
  if (!name || name === state.layout.sections[index].name || sectionNameTaken(name, index)) return renderProjects();
  const l = cloneLayout();
  // A rename, not a new section: the server renames the folder with everything in it.
  l.sections[index].from = l.sections[index].name;
  l.sections[index].name = name;
  await saveLayout(l);
}


export function showSectionMenu(index, e) {
  if (state.renaming) return;
  e.preventDefault();
  closeMenu();
  const menu = $('#sec-menu');
  menu.dataset.sec = String(index);
  const visible = visibleSectionIndices(), position = visible.indexOf(index);
  menu.querySelector('[data-act="up"]').hidden = position <= 0;
  menu.querySelector('[data-act="down"]').hidden = position < 0 || position >= visible.length - 1;
  menu.querySelector('[data-act="delete"]').hidden = index < 0;  // Unsorted is not a section to delete
  placeMenu(menu, e.clientX, e.clientY);
}


export function sectionDragHandlers(nav) {
  // Drag a live project onto a section (end of it) or onto another project (before/after it).
  const clearMarks = clearDropMarks;
  const target = (e) => {
    const sec = e.target.closest('.sec');
    if (!sec) return null;
    const over = e.target.closest('.proj');
    if (over && over.dataset.id !== inventoryDragId) {
      const r = over.getBoundingClientRect();
      return { sec, over, after: e.clientY > r.top + r.height / 2 };
    }
    return { sec, over: null, after: true, self: over?.dataset.id === inventoryDragId };
  };
  // A drop that would leave the project where it is: no marker, nothing saved.
  const unchanged = (t) => {
    const dragged = [...nav.querySelectorAll('.proj')].find((p) => p.dataset.id === inventoryDragId);
    if (!t || !dragged || dragged.closest('.sec') !== t.sec) return false;
    if (t.self || t.sec.dataset.sec === '-1') return true;  // Unsorted keeps no order of its own
    const prev = dragged.previousElementSibling, next = dragged.nextElementSibling;
    if (!t.over) return !next?.classList.contains('proj');  // already last in the section
    return t.after ? t.over === prev : t.over === next;
  };
  return {
    onSectionDragOver: (e) => {
      if (!inventoryDragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const t = target(e);
      clearMarks();
      if (unchanged(t)) return;
      if (t?.over) markDrag({ row: { id: t.over.dataset.id, position: t.after ? 'after' : 'before' }, section: null });
      else if (t) markDrag({ row: null, section: Number(t.sec.dataset.sec) });
    },
    onSectionDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget) && dragMarks().section === Number(e.currentTarget.dataset.sec)) markDrag({ section: null }); },
    onSectionDrop: action(async (e) => {
      e.preventDefault();
      const t = target(e);
      const id = inventoryDragId;
      if (unchanged(t)) { clearMarks(); return; }
      clearMarks();
      if (!t || !id) return;
      const index = Number(t.sec.dataset.sec);
      // By name: the section's position can change while an earlier move is saved (an emptied section goes away).
      const into = index >= 0 ? state.layout.sections[index]?.name.toLowerCase() : null, beside = t.over?.dataset.id, after = t.after;
      await saveLayout((l) => {
        const section = into === null ? null : l.sections.find((s) => s.name.toLowerCase() === into);
        if (into !== null && !section) return l;
        for (const s of l.sections) s.items = s.items.filter((x) => x !== id);
        if (section) {
          const items = section.items;
          let at = items.length;
          if (beside) {
            const i = items.indexOf(beside);
            if (i >= 0) at = after ? i + 1 : i;
          }
          items.splice(at, 0, id);
        }  // dropped on Unsorted: in no section
        return l;
      }, undefined, 'Not moved');
    }),
  };
}

export let layoutSaves;
export let layoutSavesPending;

export function init() {


/**
 * Saves the layout (optimistically: the list shows it at once). `change` is the new layout, or a function that makes
 * it from a copy of the current one. Saves run one at a time: a change made while an earlier one is still being saved
 * and reloaded shows at once and is saved after it, on the layout the server then holds. Sent early it carried the
 * earlier revision, so the server refused it and the project went back. A refusal (409) says why in a notice and the
 * list shows what the server kept.
 */
layoutSaves = Promise.resolve();
layoutSavesPending = 0;
}
