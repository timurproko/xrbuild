const CROP = 512;

export function createIconCrop(canvas, studio) {
  function fitCrop(img) {
    const scale = Math.min(CROP / img.naturalWidth, CROP / img.naturalHeight);
    return { img, fit: scale, scale, x: (CROP - img.naturalWidth * scale) / 2, y: (CROP - img.naturalHeight * scale) / 2 };
  }
  function drawCrop() {
    const c = studio.crop;
    const ctx = canvas.getContext('2d');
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
  return { fitCrop, drawCrop };
}
