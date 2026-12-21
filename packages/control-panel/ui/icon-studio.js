export function createIconStudio({ $, action, api, projectUrl, iconSrc, loadProjects, allProjects }) {

  const studio = { project: null, frameOrigin: location.origin, helloTimer: 0, nextId: 1, pending: new Map(), paused: false };

  function studioPause(paused) {
    studio.paused = paused;
    const btn = $('#studio-pause');
    btn.setAttribute('aria-pressed', String(paused));
    // No input reaches the app while paused: drags would pile up in its controls and jump on resume.
    $('#studio-live').classList.toggle('paused', paused);
    btn.querySelector('.studio-pause-label').textContent = paused ? 'Play' : 'Pause';
  }

  function studioMessage(kind, text = '', { pick = false, play = false } = {}) {
    const el = $('#studio-msg');
    const message = el.querySelector('.text');
    el.hidden = !kind;
    el.dataset.kind = kind ?? '';
    message.textContent = text;
    message.hidden = !text;
    $('#studio-play').hidden = !play;
    $('#studio-pick').hidden = !pick;
  }

  async function saveStudioIcon(p, png) {
    const updated = await api('PUT', `${projectUrl(p.id)}/icon`, new Blob([png], { type: 'image/png' }));
    $('#studio-current').src = iconSrc(updated);
    studio.project = updated;
    await loadProjects();
  }

  const studioPreviewUrl = (p) => `/icon-preview.html?model=${encodeURIComponent(p.icon.model)}`;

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

  function clearStudioUpload() {
    if (studio.uploadUrl) URL.revokeObjectURL(studio.uploadUrl);
    studio.upload = null;
    studio.uploadUrl = null;
    studio.crop = null;
    $('#studio-image').hidden = true;
    $('#studio-clear').hidden = true;
    if (studio.mode === 'upload') studioControls(false);
  }


  const CROP = 512;

  function fitCrop(img) {
    const scale = Math.min(CROP / img.naturalWidth, CROP / img.naturalHeight);
    return { img, fit: scale, scale, x: (CROP - img.naturalWidth * scale) / 2, y: (CROP - img.naturalHeight * scale) / 2 };
  }

  function drawCrop() {
    const c = studio.crop;
    const ctx = $('#studio-image').getContext('2d');
    ctx.clearRect(0, 0, CROP, CROP);
    if (!c) return;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c.img, c.x, c.y, c.img.naturalWidth * c.scale, c.img.naturalHeight * c.scale);
  }

  function zoomCrop(factor, px = CROP / 2, py = CROP / 2) {
    const c = studio.crop;
    if (!c) return;
    const scale = Math.min(Math.max(c.scale * factor, c.fit / 4), c.fit * 16);
    c.x = px - (px - c.x) * (scale / c.scale);
    c.y = py - (py - c.y) * (scale / c.scale);
    c.scale = scale;
    drawCrop();
  }

  {
    const canvas = $('#studio-image');
    let last = null;
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * (CROP / r.width), y: (e.clientY - r.top) * (CROP / r.height) };
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!studio.crop || (e.button !== 0 && e.button !== 2)) return;
      last = { ...at(e), zoom: e.button === 2, start: at(e) };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!last) return;
      const p = at(e);
      if (last.zoom) zoomCrop(Math.exp(-(p.y - last.y) / CROP * 2), last.start.x, last.start.y);
      else {
        studio.crop.x += p.x - last.x;
        studio.crop.y += p.y - last.y;
        drawCrop();
      }
      last = { ...p, zoom: last.zoom, start: last.start };
    });
    const end = () => { last = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', (e) => {
      if (!studio.crop) return;
      e.preventDefault();
      const p = at(e);
      zoomCrop(Math.exp(-e.deltaY / 500), p.x, p.y);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function openStudioUpload(p) {
    studioMode(p, 'upload');
    $('#studio').showModal();
    document.activeElement?.blur();
    studioMessage('info', 'Choose a PNG for this project\'s icon.', { pick: true });
  }

  function showStudioUpload(file) {
    if (file.type && file.type !== 'image/png') {
      studioMessage('info', 'The icon must be a PNG.', { pick: true });
      return;
    }
    if (studio.mode !== 'upload') studioMode(studio.project, 'upload');
    clearStudioUpload();
    studio.upload = file;
    studio.uploadUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (studio.upload !== file) return;
      studio.crop = fitCrop(img);
      studioMessage(null);
      $('#studio-image').hidden = false;
      drawCrop();
      $('#studio-clear').hidden = false;
      studioControls(true, true);
      $('#studio-hint').textContent = 'Drag to move · right-drag or scroll to zoom';
    };
    img.onerror = () => studioMessage('info', 'The file could not be read as a PNG.', { pick: true });
    img.src = studio.uploadUrl;
  }

  function openStudio(p) {
    const dlg = $('#studio');
    studioMode(p, 'render');
    dlg.showModal();
    document.activeElement?.blur();  // no focus ring on the close button right away

    if (p.icon?.model) {
      studioControls(true);
      return loadStudioPreview(studioPreviewUrl(p));
    }
    if (!p.entryExists && p.manifest?.scripts?.build) studioMessage('info', '', { pick: true, play: true });
    else studioMessage('info', NO_3D_ICON, { pick: true });
  }

  $('#studio-play').addEventListener('click', action(() => prepareStudioPreview(studio.project)));

  $('#studio-reset').addEventListener('click', () => {
    if (studio.mode === 'upload') {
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

  $('#studio-take').addEventListener('click', action(async () => {
    const p = studio.project;
    const btn = $('#studio-take');
    btn.disabled = true;
    try {
      const png = studio.mode === 'upload'
        ? await new Promise((resolve) => $('#studio-image').toBlob(resolve, 'image/png'))
        : await studioCapture();
      if (!png) throw new Error('the framed image could not be saved as PNG');
      await saveStudioIcon(p, png);
    } finally {
      btn.disabled = false;
    }
  }));


  $('#studio-pick').addEventListener('click', () => $('#studio-file').click());
  $('#studio-clear').addEventListener('click', () => {
    clearStudioUpload();
    $('#studio-current').src = iconSrc(studio.project);
    studioMessage('info', 'Choose a PNG for this project\'s icon.', { pick: true });
  });
  $('#studio-file').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) showStudioUpload(file);
  });


  return { openStudio, openStudioUpload };
}
