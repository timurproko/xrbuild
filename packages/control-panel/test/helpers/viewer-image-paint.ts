export async function waitForViewerImagePaint(
  evaluate: (expression: string) => Promise<unknown>,
  until: (expression: string, description: string) => Promise<void>,
) {
  const images = `[...document.querySelectorAll('dialog.shot-viewer[open] .shot-frame img')]`;
  await until(`${images}.length > 0 && ${images}.every(i => i.complete && i.naturalWidth > 0)`, 'the viewer images have loaded');
  // The frame can have its final size before any image is drawn. Leave a frame to paint after decoding.
  await evaluate(`Promise.all(${images}.map(i => i.decode())).then(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))`);
}
