import { createIconCrop } from './icon-crop.js';

export function createIconUpload({ $, studio, studioMode, studioMessage, studioControls }) {
  const { fitCrop, drawCrop } = createIconCrop($('#studio-image'), studio);

  function clearStudioUpload() {
    if (studio.uploadUrl) URL.revokeObjectURL(studio.uploadUrl);
    studio.upload = null;
    studio.uploadUrl = null;
    studio.crop = null;
    $('#studio-image').hidden = true;
    $('#studio-clear').hidden = true;
    if (studio.mode === 'upload') studioControls(false);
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
  return { clearStudioUpload, showStudioUpload, fitCrop, drawCrop };
}
