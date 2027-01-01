type Evaluate = (expression: string) => Promise<unknown>;
type Send = (method: string, params?: object) => Promise<unknown>;
export type BackdropReading = { surface: number[]; sampled: number; theme: string; off: { x: number; y: number; rgb: number[] }[] };

/**
 * What a real screenshot shows of the page between the header's bottom edge and the top of the status bar or open drawer,
 * outside the floating dialog `dialog` and its shadow, against the theme's page surface: `off` lists every sampled point
 * whose colour is not that surface, so it is empty only when nothing of the page shows through. Notices are left out.
 */
export async function backdropPixels(evaluate: Evaluate, send: Send, dialog: string): Promise<BackdropReading> {
  // The dialog's overlay shadow spreads 40 px around it and 14 px further down.
  const plan = await evaluate(`(()=>{const r=e=>e.getBoundingClientRect(),d=r(document.querySelector(${JSON.stringify(dialog)})),pad=64;
    const top=r(document.querySelector('header.ds-app-bar')).bottom,drawer=document.querySelector('#ds-console:not([hidden])'),floor=r(drawer??document.querySelector('footer.ds-status-bar')).top;
    const skip=[{left:d.left-pad,top:d.top-pad,right:d.right+pad,bottom:d.bottom+pad},...[...document.querySelectorAll('.ds-toasts > *')].map(r)];
    const probe=document.createElement('i');probe.style.background='var(--ds-surface-page)';document.body.append(probe);const surface=getComputedStyle(probe).backgroundColor.match(/[\\d.]+/g).slice(0,3).map(Number);probe.remove();
    const points=[];for(let y=top+6;y<=floor-6;y+=20)for(let x=6;x<=innerWidth-6;x+=20)if(!skip.some(s=>x>=s.left&&x<=s.right&&y>=s.top&&y<=s.bottom))points.push([Math.round(x),Math.round(y)]);
    return {surface,points,theme:document.documentElement.dataset.theme};})()`) as { surface: number[]; points: [number, number][]; theme: string };
  const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
  const colours = await evaluate(`(async()=>{const image=await createImageBitmap(new Blob([Uint8Array.from(atob('${data}'),c=>c.charCodeAt(0))],{type:'image/png'})),canvas=new OffscreenCanvas(image.width,image.height),c=canvas.getContext('2d');c.drawImage(image,0,0);
    const px=c.getImageData(0,0,image.width,image.height).data;return ${JSON.stringify(plan.points)}.map(([x,y])=>{const i=(y*image.width+x)*4;return [px[i],px[i+1],px[i+2]];});})()`) as number[][];
  // A channel may round one or two steps off when the screenshot is encoded.
  const off = colours.flatMap((rgb, i) => rgb.every((v, c) => Math.abs(v - plan.surface[c]) <= 2) ? [] : [{ x: plan.points[i][0], y: plan.points[i][1], rgb }]);
  return { surface: plan.surface, sampled: plan.points.length, theme: plan.theme, off };
}
