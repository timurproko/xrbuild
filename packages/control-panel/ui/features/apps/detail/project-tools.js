import { settingsWriter, withRunReceipt, api, buildSettings, action } from '../api.js';
import { projectUrl, $, state } from '../core.js';
import { showProgressDialog } from '../header.js';
import { openFloating } from '../../../design-system/design-system.js';
import { closeMenu } from '../menus.js';
import { showProjectTools } from '../page-menus.tsx';
import { vscodeLink } from '../run-params.js';
import { projectSurface } from './surface.js';
import { openWithStatus } from './package-setup.js';

export async function startSourceExport(p) {
  const pending = settingsWriter.entry(p.id);
  await pending?.running;
  if (pending?.error) throw pending.error;
  // Export packages what RUN shows, as Build does.
  const job = await withRunReceipt(p.id, (receipt) => api('POST', `${projectUrl(p.id)}/export-source`, { receipt }), buildSettings);
  showProgressDialog('source', job);
}

export function projectFolderAction(p) {
  const surface = p.manifest ? projectSurface(p) : 'display';
  if (surface === 'publish') return null;
  return surface === 'build' && p.packaging?.available
    ? { id: 'out-path', label: 'Open package folder…', open: () => api('POST', '/api/packages/open-folder', { channel: p.packaging.channel }) }
    : { id: 'open-dir', label: 'Open project folder…', open: () => api('POST', `${projectUrl(p.id)}/open-folder`) };
}

/** The tools menu stays open across a redraw: it is anchored to the button again, which React keeps in place. */
export function reanchorProjectTools() {
  const button = $('#project-tools'), menu = $('#project-tools-menu');
  if (button && !menu.hidden) { openFloating(menu, { anchor: button, align: 'end', focus: false }); button.setAttribute('aria-expanded', 'true'); }
}

export function openProjectTools(button, p) {
  const menu = $('#project-tools-menu');
  if (!menu.hidden) return closeMenu();
  closeMenu();
  const busy = !!state.run && state.run.phase !== 'idle' || [...state.jobs.values()].some(job => !job.background && ['running', 'queued'].includes(job.state));
  menu.dataset.project = p.id;
  const folder = projectFolderAction(p);
  showProjectTools(menu, { folder: folder ? { id: folder.id, label: folder.label } : null, hasManifest: !!p.manifest,
    disabled: busy || p.manifest?.kind !== 'app', bundled: p.origin === 'bundled',
    manifestUrl: p.manifest && p.origin !== 'bundled' ? vscodeLink(`${p.dir}/${p.manifestFile ?? 'app.json'}`) : '',
    onChoose: action(async (act, element) => {
      closeMenu();
      if (act === 'folder' && folder) await openWithStatus(element, folder.open, { silent: true });
      if (act === 'export') await startSourceExport(p);
      if (act === 'manifest' && p.origin === 'bundled') await api('POST', `${projectUrl(p.id)}/open-manifest`);
    }),
  });
  openFloating(menu, { anchor: button, align: 'end' });
  button.setAttribute('aria-expanded', 'true');
}
