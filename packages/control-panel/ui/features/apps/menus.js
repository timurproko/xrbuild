// Apps page script: menus.
import { openFloating } from '../../design-system/design-system.js';
import { mountAudioInputMenu, mountDisplayMenu, mountIconMenu, mountProjectMenu, mountSectionMenu, updateIconMenu } from './page-menus.tsx';
import { refreshAudioInputs } from './run-params/audio-inputs.ts';
import { createVersionMenu } from '../shell/version-menu.js';
import { versionFieldProblem } from '../../shared/models/package-version.ts';
import { menuKeyboard } from '../shell/navigation.js';
import { $, projectUrl, state } from './core.js';
import { action, api, ask, report } from './api.js';
import { allProjects, duplicateProject, loadMonitors, loadProjects } from './loading.js';
import { openStudio, openStudioUpload } from './icon-studio.js';
import { effectiveReleases, releasesOf, savedManifest, selected } from './detail.js';
import { cloneLayout, revealSection, saveLayout, visibleSectionIndices } from './sections.js';
import { renderDetail } from './workflow.js';
import { renderJobsSoon } from './debug.js';
import { renderProjects } from './projects-list.js';



// ---- right-click menu and rename -----------------------------------------------------------

/** Shows a menu at the cursor, kept inside the window. */
export function placeMenu(menu, x, y) {
  openFloating(menu, { x, y });
}


/**
 * The project thumbnail's menu: the default sphere's colour (while the project has no icon of its own), Upload
 * image… (a PNG), Render 3D… (the icon studio, when the build has a 3D icon) and Remove (back to the sphere).
 */
function openIconMenu(x, y, p) {
  closeMenu();
  const menu = $('#icon-menu');
  menu.dataset.project = p.id;
  updateIconMenu({ custom: !!p.icon?.custom, color: p.manifest?.iconColor ?? 'blue', hasModel: !!p.icon?.model });
  placeMenu(menu, x, y);
}


export function openMenu(x, y, projectId) {
  closeMenu();
  const menu = $('#ctx-menu');
  const p = allProjects().find((x) => x.id === projectId);
  menu.dataset.project = projectId;
  menu.querySelector('[data-act="rename"]').hidden = !p?.manifest;  // a broken manifest can only be deleted
  menu.querySelector('[data-act="favicon"]').hidden = !p?.manifest;
  menu.querySelector('[data-act="duplicate"]').hidden = !p?.manifest || !!p.archived;
  menu.querySelector('[data-act="rebuild-app"]').hidden = p?.manifest?.kind !== 'app' || !p.manifest.scripts?.build;
  menu.querySelector('[data-act="migrate-runtime"]').hidden = !p?.manifest || !p.legacyRuntime || p.origin === 'bundled' || !!p.running;
  const deletion = menu.querySelector('[data-act="delete"]');
  deletion.hidden = p?.origin === 'bundled' || !!p?.running;
  // Archive for live projects, Unarchive for archived ones
  const arch = menu.querySelector('[data-act="archive"]');
  arch.textContent = p?.archived ? 'Unarchive' : 'Archive';
  arch.hidden = !!p?.running;
  placeMenu(menu, x, y);
}

// A dropdown's option list closes itself: don't hide the list the same click opened.
// Presets menus (Run, Hands), the status bar's More menu and the design system's popover menus close themselves on an
// outside press and Escape: a page-wide close would hide one on the very click that opened it.
export const closeMenu = () => {
  document.querySelectorAll('.menu:not(.dropdown-list):not(.ds-preset-menu):not(.ds-preset-context):not(.ds-status-more-menu):not(.ds-popover-menu)').forEach((m) => { m.hidden = true; });
  $('#panel-menu-button')?.setAttribute('aria-expanded', 'false');
  $('#project-tools')?.setAttribute('aria-expanded', 'false');
  $('#plugin-sort')?.setAttribute('aria-expanded', 'false');
  $('#ctx-menu [data-act="favicon"]')?.setAttribute('aria-expanded', 'false');
};

/** The versions already published to the app's chosen publisher: Next version cannot be one of them, or below them. */
export function publishedVersions(p) {
  const releases = releasesOf(p), catalog = releases ? effectiveReleases(p, p.manifest?.publication?.publisher ?? '', releases) : null;
  return (catalog?.releases ?? []).map((release) => release.version).filter(Boolean);
}

export function versionInputProblem(p, input) {
  if (input.id === 'act-version') return versionFieldProblem(input.value, { kind: 'package' });
  if (input.name === 'publication.version') return versionFieldProblem(input.value, { kind: 'publication', published: publishedVersions(p) });
  return null;
}


/** Favicon: the icon menu as a submenu beside the row menu, which stays open behind it. */
function openFaviconSubmenu(item, id) {
  const p = allProjects().find((x) => x.id === id);
  if (!p?.manifest) return;
  const rect = item.getBoundingClientRect();
  openIconMenu(rect.right + 4, rect.top, p);
  $('#ctx-menu').hidden = false;
  item.setAttribute('aria-expanded', 'true');
}


async function migrateRuntime(id) {
  if (!confirm('Migrate this app to a standalone runtime? Imports, Vite config and the project filename will change. The job records the diff. Commit or back up local changes first.')) return;
  const job = await api('POST', `${projectUrl(id)}/migrate-runtime`);
  state.jobs.set(job.id, { ...job, lines: [] });
  renderJobsSoon();
}


async function rebuildApp(id) {
  const job = await api('POST', `${projectUrl(id)}/rebuild-app`);
  state.jobs.set(job.id, { ...job, lines: state.jobs.get(job.id)?.lines ?? [] });
  renderJobsSoon();
  // Rebuild is background work; leave its output collapsed unless the user explicitly opens the job.
}


/**
 * Archive (live -> archive/) or Unarchive (archived -> back), no confirmation: either is undone
 * by the other. The list stays where it is; the project leaves it.
 */
export async function archiveProject(id, targetView = null) {
  const p = allProjects().find((x) => x.id === id);
  const result = await api('POST', `${projectUrl(id)}/${p?.archived ? 'unarchive' : 'archive'}`);
  if (targetView && p) {
    state.view = targetView;
    state.search = null;
    state.selected = result.id;
    localStorage.setItem('panel.view', state.view);
    localStorage.setItem('panel.selected', state.selected);
  } else if (state.selected === id) state.selected = null;
  await loadProjects();
}


/**
 * Moves the project folder to the Recycle Bin, after a confirmation. The dialog stays open with its buttons
 * disabled until the folder is gone and the list is refreshed, so it closes as the project leaves the list.
 */
async function deleteProject(id) {
  await ask({
    title: 'Delete project',
    message: 'The project folder goes to the Recycle Bin. You can restore it from there.',
    ok: 'Delete',
    danger: true,
    validate: async () => {
      await api('POST', `${projectUrl(id)}/delete`);
      if (state.selected === id) state.selected = null;
      await loadProjects();
      return null;
    },
  });
}


/** Edits a project's name in place in the list, independently of its package title. */
function startRename(id) {
  const p = allProjects().find((x) => x.id === id);
  const nameEl = document.querySelector(`.proj[data-id="${CSS.escape(id)}"] .name`);
  if (!p?.manifest || !nameEl) return;
  state.renaming = true;
  const font = getComputedStyle(nameEl), height = nameEl.getBoundingClientRect().height;
  const finish = async (save, name) => {
    if (!save) {
      state.renaming = false;
      state.projectNameEdit = null;
      renderProjects();
      document.querySelector(`.proj[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      return;
    }
    try {
      if (save && name && name !== p.manifest.name) {
        const m = structuredClone(p.manifest);
        m.name = name;
        await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest: savedManifest(p, m), mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
      }
    } catch (e) {
      report(e);
    } finally {
      state.renaming = false;
      state.projectNameEdit = null;
      await loadProjects();
    }
  };
  state.projectNameEdit = { id, edit: { value: p.manifest.name, label: 'Project name', anchorLeft: nameEl.getBoundingClientRect().left, height,
    fontSize: font.fontSize, fontFamily: font.fontFamily, lineHeight: font.lineHeight, letterSpacing: font.letterSpacing,
    onFinish: (save, name) => void finish(save, name) } };
  renderProjects(true);
}

// The microphone list the open menu belongs to, by its field name: Refresh redraws the dropdown, so the keyboard's focus
// goes back to the one drawn then.
let audioInputField = '';
const audioInputButton = () => document.querySelector(`#detail [name="${CSS.escape(audioInputField)}"]`)?.closest('.dropdown')?.querySelector('.dropdown-btn');

/**
 * A microphone list's menu, Refresh: right-click the dropdown, or the context-menu key or Shift+F10 on it. `event` is the
 * dropdown's own contextmenu or keydown.
 */
export function openAudioInputMenu(event) {
  const keyboard = event.type === 'keydown';
  if (keyboard && !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
  const owner = event.currentTarget, button = owner.querySelector('.dropdown-btn');
  if (!button || button.disabled) return;
  event.preventDefault();
  event.stopPropagation();
  closeMenu();
  audioInputField = owner.querySelector('input[type="hidden"]')?.name ?? '';
  const box = button.getBoundingClientRect(), menu = $('#audio-input-menu');
  placeMenu(menu, keyboard || !event.clientX ? box.left : event.clientX, keyboard || !event.clientY ? box.bottom : event.clientY);
  if (keyboard) menu.querySelector('[role="menuitem"]')?.focus();
}

export let wireVersionField;

export function init() {


mountIconMenu($('#icon-menu'), action(async (b) => {
  const menu = $('#icon-menu');
  const p = allProjects().find((x) => x.id === menu.dataset.project);
  if (!p) return;
  if (b.dataset.act === 'upload-icon') {
    closeMenu();
    openStudioUpload(p);
    return;
  }
  if (b.dataset.act === 'render-icon') {
    closeMenu();
    openStudio(p);
    return;
  }
  if (b.dataset.act === 'remove-icon') {
    closeMenu();
    await api('DELETE', `${projectUrl(p.id)}/icon`);
    await loadProjects();
    return;
  }
  const color = b.dataset.iconColor;
  // The sphere is the only generated shape: a colour choice also clears a shape left by an older panel.
  if (!color || (color === (p.manifest.iconColor ?? 'blue') && !p.manifest.iconShape)) return;
  const m = structuredClone(p.manifest);
  if (color === 'blue') delete m.iconColor;  // blue is the default
  else m.iconColor = color;
  delete m.iconShape;
  await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest: savedManifest(p, m), mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
  await loadProjects();
  // Keep the palette open so the generated icon behind it acts as a live preview while cycling.
  updateIconMenu({ custom: false, color, hasModel: !!p.icon?.model });
}));


wireVersionField = createVersionMenu($('#version-menu'), { closeMenu, placeMenu, selectedId: () => selected()?.id ?? null });

$('#project-tools-menu').addEventListener('keydown', (e) => menuKeyboard(e, $('#project-tools-menu'), () => { closeMenu(); $('#project-tools')?.focus(); }));


mountSectionMenu($('#sec-menu'), action(async (act) => {
  const index = Number($('#sec-menu').dataset.sec);
  closeMenu();
  if (act === 'new') {
    const name = (await ask({ title: 'New section', input: { label: 'Section name', value: '' }, ok: 'Create' }))?.toLowerCase();
    if (!name) return;
    const existing = state.layout.sections.findIndex((section) => section.name.toLowerCase() === name);
    if (existing >= 0) return revealSection(existing);
    const l = cloneLayout();
    l.sections.push({ name, items: [] });
    return saveLayout(l, l.sections.length - 1);
  }
  if (act === 'rename') {
    $(`#projects .sec[data-sec="${index}"] .sec-head`)?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    return;
  }
  if (act === 'delete') {
    if (index < 0) return;
    const l = cloneLayout();
    l.sections.splice(index, 1);  // its projects move to Unsorted, other files in its folder to the Recycle Bin
    await saveLayout(l);
    return;
  }
  const visible = visibleSectionIndices(), position = visible.indexOf(index);
  const to = visible[act === 'up' ? position - 1 : act === 'down' ? position + 1 : -1];
  if (position < 0 || to === undefined) return;
  const l = cloneLayout();
  [l.sections[index], l.sections[to]] = [l.sections[to], l.sections[index]];
  await saveLayout(l);
}));

// A colour swatch opens its own popover (a .menu) on this same click; closing menus here would hide it at once.
addEventListener('click', (e) => { if (!e.target.closest('.menu, #panel-menu-button, #project-tools, #plugin-sort, .dropdown, [data-component-color]')) closeMenu(); });

addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

addEventListener('scroll', (event) => { if (!event.target.closest?.('.dropdown-list')) closeMenu(); }, true);

addEventListener('blur', closeMenu);


mountDisplayMenu($('#display-menu'), action(async () => {
  const menu = $('#display-menu');
  const p = allProjects().find((project) => project.id === menu.dataset.project);
  closeMenu();
  await loadMonitors();
  if (!p || selected()?.id !== p.id) return renderDetail(false);
  // A screen that is gone stays chosen, shown as not available, until the person chooses another one.
  renderDetail(false);
}));

mountAudioInputMenu($('#audio-input-menu'), action(async () => {
  const keyboard = !!document.activeElement?.closest('#audio-input-menu');
  closeMenu();
  await refreshAudioInputs();
  if (keyboard) audioInputButton()?.focus();
}));

$('#audio-input-menu').addEventListener('keydown', (event) => menuKeyboard(event, $('#audio-input-menu'), () => { closeMenu(); audioInputButton()?.focus(); }));

mountProjectMenu($('#ctx-menu'), (act, button) => {
  const id = $('#ctx-menu').dataset.project;
  if (act === 'favicon') return openFaviconSubmenu(button, id);
  closeMenu();
  if (act === 'rename') startRename(id);
  if (act === 'duplicate') duplicateProject(id).catch(report);
  if (act === 'rebuild-app') rebuildApp(id).catch(report);
  if (act === 'migrate-runtime') migrateRuntime(id).catch(report);
  if (act === 'delete') deleteProject(id).catch(report);
  if (act === 'archive') archiveProject(id).catch(report);
});
}
