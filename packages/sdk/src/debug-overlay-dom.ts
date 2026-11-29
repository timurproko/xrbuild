import { overlayEyes, type DebugOverlayConfig, type OverlayMount } from './debug-overlay.ts';

export async function mountOverlay(config: DebugOverlayConfig, channelUrl: string, stereo: boolean): Promise<OverlayMount> {
  const moduleUrl = new URL(config.module, location.href).href;
  const clientUrl = new URL('client.mjs', moduleUrl).href;
  const chartsUrl = new URL(config.charts, location.href).href;
  const [library, clients, charts] = await Promise.all([
    import(/* @vite-ignore */ moduleUrl), import(/* @vite-ignore */ clientUrl), import(/* @vite-ignore */ chartsUrl),
  ]);
  const cards = library.createCards(charts);
  // One socket and one aggregate topic watch shared by both eyes.
  const client = clients.createDebugClient();
  const root = document.createElement('div');
  root.className = 'xrb-debug-overlay';
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;';
  const style = document.createElement('style');
  style.textContent = '.xrb-debug-overlay *{pointer-events:none!important;user-select:none}.xrb-debug-overlay .xrb-debug-card{background:var(--overlay-surface);color:#edf1f8;--muted:#b8c2d2;--line:#697386;--ok:#74d6a0;--warn:#ffd16b;--err:#ff8b87}';
  root.append(style);
  document.body.append(root);
  const options = config.preset.overlay ?? { position: 'top', opacity: .7, size: 'medium' };
  const scale = options.size === 'small' ? .75 : options.size === 'large' ? 1.25 : 1;
  root.style.setProperty('--overlay-surface', `rgba(18,24,35,${options.opacity})`);
  let mounts: { dispose(): void }[] = [], regions: HTMLElement[] = [];
  const clear = () => { for (const mount of mounts) mount.dispose(); mounts = []; for (const eye of regions) eye.remove(); regions = []; };
  const rebuild = (isStereo: boolean) => {
    clear();
    for (const region of overlayEyes(isStereo)) {
      const eye = document.createElement('div');
      eye.style.cssText = `position:absolute;top:0;bottom:0;left:${region.left};width:${region.width};overflow:hidden;`;
      const sheet = document.createElement('div');
      sheet.style.cssText = `position:absolute;display:grid;gap:8px;padding:8px;box-sizing:border-box;zoom:${scale};max-height:100%;overflow:hidden;`;
      const column = options.position === 'left' || options.position === 'right';
      if (column) sheet.style.cssText += `top:0;${options.position}:0;width:38%;grid-template-columns:minmax(0,1fr);`;
      else sheet.style.cssText += `left:0;right:0;${options.position === 'bottom' ? 'bottom:0' : 'top:0'};grid-template-columns:repeat(${Math.max(1, config.preset.cards.length)},minmax(0,1fr));${options.position === 'fill' ? 'bottom:0;align-content:stretch;' : ''}`;
      eye.append(sheet); root.append(eye); regions.push(eye);
      mounts.push(cards.mountCards(sheet, config.preset.cards, { client, running: () => true }));
    }
  };
  rebuild(stereo);
  client.connect(channelUrl);
  return { rebuild, dispose() { clear(); client.close(); root.remove(); } };
}
