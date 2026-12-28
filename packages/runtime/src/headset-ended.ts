// Match the standalone sign-in result card without loading panel CSS, fonts, or code into an app.
const title = 'Run ended', detail = 'Start it again in the development panel.';
const icon = { viewBox: '0 0 28 28', width: '28', height: '28', 'aria-hidden': 'true' };
const mark = {
  circle: { cx: '14', cy: '14', r: '13', fill: 'none', stroke: 'currentColor', 'stroke-width': '2' },
  rect: { x: '9', y: '9', width: '10', height: '10', rx: '2', fill: 'currentColor' },
};
const attrs = (values: Record<string, string>) => Object.entries(values).map(([name, value]) => `${name}="${value}"`).join(' ');
const card = `<main><svg ${attrs(icon)}>${Object.entries(mark).map(([tag, values]) => `<${tag} ${attrs(values)}/>`).join('')}</svg><h1 id="run-ended-title">${title}</h1><p id="run-ended-detail">${detail}</p></main>`;
const palette = 'color-scheme:dark;font:16px system-ui,sans-serif;color:#eef0f5';
const cardStyles = `main{width:min(100%,28rem);box-sizing:border-box;text-align:center;border:1px solid #2d3747;border-radius:1rem;background:#171d28;padding:2rem}
svg{display:block;margin:0 auto 1rem;color:#b7bfcc} h1{font-size:1.25rem;margin:0} p{color:#b7bfcc;margin:.6rem 0 0}`;

/** An expired built URL may still reach the panel, but must never load the app or offer Enter. */
export const headsetEndedDocument = () => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>:root{${palette};background:#0e1219}body{margin:0;display:grid;place-items:center;min-height:100dvh;padding:1.5rem;box-sizing:border-box}${cardStyles}</style>${card}</html>`;

/** Top-layer modal for the one retired app page that could not be closed. An existing app dialog is behind it and inert. */
export function showHeadsetEnded(): void {
  const host = document.createElement('div');
  host.dataset.appHeadsetEnded = '';
  host.style.setProperty('display', 'contents', 'important');
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`:host{all:initial!important;display:contents!important}
  dialog{all:initial;${palette};visibility:visible;box-sizing:border-box;position:fixed;inset:0;width:100%;height:100%;margin:0;padding:1.5rem;display:grid;place-items:center;background:transparent;overflow:auto;overscroll-behavior:contain}
  dialog::backdrop{background:rgba(8,12,18,.64)}${cardStyles}`);
  shadow.adoptedStyleSheets = [sheet];
  const dialog = document.createElement('dialog'), main = document.createElement('main');
  const heading = document.createElement('h1'), text = document.createElement('p');
  heading.id = 'run-ended-title'; heading.textContent = title;
  text.id = 'run-ended-detail'; text.textContent = detail;
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.setAttribute('aria-describedby', text.id);
  const svgNode = (tag: string, values: Record<string, string>) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(values)) node.setAttribute(name, value);
    return node;
  };
  const svg = svgNode('svg', icon);
  svg.append(...Object.entries(mark).map(([tag, values]) => svgNode(tag, values)));
  main.append(svg, heading, text); dialog.append(main); shadow.append(dialog);
  dialog.addEventListener('cancel', event => event.preventDefault());
  document.documentElement.append(host);
  if (document.body) document.body.inert = true;
  document.documentElement.style.setProperty('overflow', 'hidden', 'important');
  dialog.showModal();
  const stop = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };
  for (const type of ['keydown', 'keyup', 'beforeinput', 'pointerdown', 'pointerup', 'click', 'contextmenu', 'wheel', 'touchmove']) {
    window.addEventListener(type, stop, { capture: true, passive: false });
  }
  const leaveFullscreen = () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  document.addEventListener('fullscreenchange', leaveFullscreen);
  leaveFullscreen();
  // If app code later opens another dialog or a popover, keep the retired-page modal last in the top layer.
  document.addEventListener('toggle', event => {
    if ((event as ToggleEvent).newState === 'open' && event.target instanceof Element && event.target.matches(':modal, :popover-open')) {
      dialog.close(); dialog.showModal();
    }
  }, true);
}
