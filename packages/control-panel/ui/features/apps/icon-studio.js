// Apps page script: icon-studio.
import { createIconUpload } from '../../shared/icon-upload.js';
import { $, projectUrl, state } from './core.js';
import { action, api, iconSrc } from './api.js';
import { allProjects, loadProjects } from './loading.js';



/** Pause / play the app preview; the app holds its animation frames while paused. */
function studioPause(paused) {
  studio.paused = paused;
  const btn = $('#studio-pause');
  btn.setAttribute('aria-pressed', String(paused));
  // No input reaches the app while paused: drags would pile up in its controls and jump on resume.
  $('#studio-live').classList.toggle('paused', paused);
  btn.querySelector('.studio-pause-label').textContent = paused ? 'Play' : 'Pause';
}


/** The studio's overlay: a spinner while loading, a plain message otherwise, none once the app answers. */
export function studioMessage(kind, text = '', { pick = false, play = false } = {}) {
  const el = $('#studio-msg');
  const message = el.querySelector('.text');
  el.hidden = !kind;
  el.dataset.kind = kind ?? '';
  message.textContent = text;
  message.hidden = !text;
  $('#studio-play').hidden = !play;
  $('#studio-pick').hidden = !pick;
}


/** Saves a PNG as the project's icon (Take, or a picked file) and refreshes the thumbnail. */
async function saveStudioIcon(p, png) {
  const updated = await api('PUT', `${projectUrl(p.id)}/icon`, new Blob([png], { type: 'image/png' }));
  $('#studio-current').src = iconSrc(updated);
  studio.project = updated;
  await loadProjects();
}


/** The studio's preview of a project's 3D icon (the build's icon.js) alone, without the app. */
const studioPreviewUrl = (p) => `/pages/icon-preview.html?model=${encodeURIComponent(p.icon.model)}`;


/** Take, Reset and the controls hint: shown for a 3D icon, enabled once its preview answers. */
function studioControls(shown, enabled = false) {
  for (const id of ['#studio-take', '#studio-reset']) {
    $(id).hidden = !shown;
    $(id).disabled = !enabled;
  }
  $('#studio-hint').hidden = !shown;
  $('#studio-hint').textContent = 'Drag to turn · middle-drag to pan · right-drag or scroll to zoom';
}


const NO_3D_ICON = 'This app has no 3D icon. Choose a PNG instead.';


function loadStudioPreview(url) {
  const preview = new URL(url, location.href);
  preview.searchParams.set('app-icon', '512');
  preview.searchParams.set('interactive', '');
  preview.searchParams.set('paused', '');
  studio.frameOrigin = preview.origin;
  studioMessage('loading', 'Loading the icon…');
  $('#studio-frame').src = preview.href;
  clearTimeout(studio.helloTimer);
  studio.helloTimer = setTimeout(() => {
    studioMessage('info', 'The 3D icon did not load. Choose a PNG instead.', { pick: true });
  }, 10000);
}


async function waitForJob(id) {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    const job = (await api('GET', '/api/jobs')).jobs.find((item) => item.id === id);
    if (job?.state === 'done') return;
    if (job?.state === 'failed') throw new Error(job.error || 'The preview build failed.');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('The preview build timed out.');
}


async function prepareStudioPreview(p) {
  const dlg = $('#studio');
  studioMessage('loading', 'Preparing preview…');
  try {
    const job = await api('POST', `${projectUrl(p.id)}/build-web`);
    await waitForJob(job.id);
    if (!dlg.open || studio.project?.id !== p.id) return;
    await loadProjects();
    const updated = allProjects().find((item) => item.id === p.id);
    if (!updated?.entryExists) throw new Error('The build finished without a preview page.');
    studio.project = updated;
    if (!updated.icon?.model) return studioMessage('info', NO_3D_ICON, { pick: true });
    studioControls(true);
    loadStudioPreview(studioPreviewUrl(updated));
  } catch (error) {
    if (!dlg.open || studio.project?.id !== p.id) return;
    studioMessage('info', error.message, { pick: true, play: true });
  }
}


/** Sets the dialog up for one mode: 'render' (a 3D icon's live preview, Take) or 'upload' (a chosen PNG, Save). */
function studioMode(p, mode) {
  studio.project = p;
  studio.mode = mode;
  $('#studio-title').textContent = mode === 'upload' ? 'Upload image' : 'Render 3D icon';
  $('#studio-preview-label').textContent = mode === 'upload' ? 'Image preview' : 'Render preview';
  $('#studio-current').src = iconSrc(p);
  studioControls(false);
  $('#studio-pause').hidden = true;
  studioPause(false);
  $('#studio-frame').hidden = mode === 'upload';
  clearStudioUpload();
}


/** Upload image…: the dialog asks for a PNG, shows it as the preview and the thumbnail, and saves it on Save. */
export function openStudioUpload(p) {
  studioMode(p, 'upload');
  $('#studio').showModal();
  document.activeElement?.blur();
  studioMessage('info', 'Choose a PNG for this project\'s icon.', { pick: true });
}


export function openStudio(p) {
  const dlg = $('#studio');
  studioMode(p, 'render');
  dlg.showModal();
  document.activeElement?.blur();  // no focus ring on the close button right away

  // A built 3D icon previews at once, its controls disabled until it answers. Without one there is nothing to
  // frame: a PNG is the icon. An unbuilt app may still have one, so it can be built here (Play here).
  if (p.icon?.model) {
    studioControls(true);
    return loadStudioPreview(studioPreviewUrl(p));
  }
  if (!p.entryExists && p.manifest?.scripts?.build) studioMessage('info', '', { pick: true, play: true });
  else studioMessage('info', NO_3D_ICON, { pick: true });
}


/** A PNG of the preview's current frame. */
async function studioCapture() {
  const id = studio.nextId++;
  const reply = await new Promise((resolve, reject) => {
    studio.pending.set(id, resolve);
    $('#studio-frame').contentWindow.postMessage({ type: 'app-icon:capture', id }, studio.frameOrigin);
    setTimeout(() => reject(new Error('the app did not answer the capture')), 5000);
  });
  if (reply.type === 'app-icon:error') throw new Error(reply.message);
  return reply.png;
}

export let studio;
export let clearStudioUpload;
export let showStudioUpload;
export let fitCrop;
export let drawCrop;

export function init() {


// ---- icon studio --------------------------------------------------------------------------

studio = state.studio;


({ clearStudioUpload, showStudioUpload, fitCrop, drawCrop } = createIconUpload({ $, studio, studioMode, studioMessage, studioControls }));


$('#studio-play').addEventListener('click', action(() => prepareStudioPreview(studio.project)));


$('#studio-reset').addEventListener('click', () => {
  if (studio.mode === 'upload') {
    // The whole image fitted again.
    if (studio.crop) studio.crop = fitCrop(studio.crop.img);
    drawCrop();
    return;
  }
  $('#studio-frame').contentWindow?.postMessage({ type: 'app-icon:reset' }, studio.frameOrigin);
});


$('#studio-pause').addEventListener('click', () => {
  studioPause(!studio.paused);
  $('#studio-frame').contentWindow?.postMessage({ type: 'app-icon:pause', paused: studio.paused }, studio.frameOrigin);
});


$('#studio').addEventListener('close', () => {
  clearTimeout(studio.helloTimer);
  clearStudioUpload();
  $('#studio-frame').src = 'about:blank';
  studio.pending.clear();
  studio.frameOrigin = location.origin;
});


window.addEventListener('message', (e) => {
  const frame = $('#studio-frame');
  if (e.source !== frame.contentWindow || e.origin !== studio.frameOrigin) return;
  const m = e.data;
  if (m?.type === 'app-icon:hello') {
    clearTimeout(studio.helloTimer);
    studioMessage(null);
    studioControls(true, true);
    $('#studio-pause').hidden = !m.canPause;
    if (m.canPause) {
      studioPause(true);
      // Also pause older SDK versions that do not recognise the preview's paused URL flag.
      frame.contentWindow?.postMessage({ type: 'app-icon:pause', paused: true }, studio.frameOrigin);
    }
  } else if (m?.type === 'app-icon:png' || m?.type === 'app-icon:error') {
    const done = studio.pending.get(m.id);
    studio.pending.delete(m.id);
    done?.(m);
  }
});


$('#studio-take').addEventListener('click', action(async () => {
  const p = studio.project;
  const btn = $('#studio-take');
  btn.disabled = true;
  try {
    // Upload: the framed square (512 x 512, transparent outside the image); Render 3D: the preview's frame.
    const png = studio.mode === 'upload'
      ? await new Promise((resolve) => $('#studio-image').toBlob(resolve, 'image/png'))
      : await studioCapture();
    if (!png) throw new Error('the framed image could not be saved as PNG');
    await saveStudioIcon(p, png);
  } finally {
    btn.disabled = false;
  }
}));
}
