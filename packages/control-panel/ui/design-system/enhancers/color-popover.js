import { enhanceRange } from './range-control.js';
import { floatingHost, positionFloating, openFloating } from './floating.js';

/* Color popover: a saturation/brightness area, a hue slider and a hex field, styled like the other menus. */
export function hexToHsv(hex){const n=parseInt(String(hex).replace('#',''),16),r=(n>>16&255)/255,g=(n>>8&255)/255,b=(n&255)/255,max=Math.max(r,g,b),d=max-Math.min(r,g,b);let h=0;if(d)h=max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4;return[(h*60+360)%360,max?d/max:0,max];}

export function hsvToHex(h,s,v){const f=n=>{const k=(n+h/60)%6;return Math.round(255*(v-v*s*Math.max(0,Math.min(k,4-k,1))));};return'#'+[f(5),f(3),f(1)].map(x=>x.toString(16).padStart(2,'0')).join('');}

let activeColor=null;

export function closeColorPopover(){activeColor?.close();}

/** Opens under the swatch from its left edge (`align: 'end'` lines up the right edges instead). The hex field has a Copy/Paste menu. */
export function openColorPopover(anchor,{value='#000000',onInput=()=>{},onClose=()=>{},align='start',paused=()=>false}={}){
 // A second click on the same swatch closes its popover instead of reopening it.
 if(activeColor?.anchor===anchor){activeColor.close();return null;}
 closeColorPopover();
 const doc=anchor.ownerDocument,pop=doc.createElement('div');
 pop.className='menu xrb-color-popover';pop.setAttribute('role','dialog');pop.setAttribute('aria-label','Choose color');
 pop.innerHTML='<div class="xrb-color-area" tabindex="0" role="slider" aria-label="Saturation and brightness"><span class="xrb-color-thumb"></span></div><input type="range" class="xrb-range xrb-hue" min="0" max="359" step="1" aria-label="Hue"><div class="xrb-color-row"><span class="xrb-color-preview"></span><input type="text" class="xrb-color-hex" maxlength="7" spellcheck="false" aria-label="Hex color"></div>';
 floatingHost(anchor).append(pop);
 const area=pop.querySelector('.xrb-color-area'),thumb=pop.querySelector('.xrb-color-thumb'),hue=pop.querySelector('.xrb-hue'),hex=pop.querySelector('.xrb-color-hex'),preview=pop.querySelector('.xrb-color-preview');
 enhanceRange(hue);
 let[h,s,v]=hexToHsv(value),current=String(value).toLowerCase();
 const paint=emit=>{current=hsvToHex(h,s,v);area.style.background=`linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${h} 100% 50%))`;thumb.style.left=`${s*100}%`;thumb.style.top=`${(1-v)*100}%`;thumb.style.background=current;hue.value=String(Math.round(h));preview.style.background=current;if(doc.activeElement!==hex)hex.value=current;if(emit)onInput(current);};
 const clamp=x=>Math.max(0,Math.min(1,x));
 const pick=e=>{const r=area.getBoundingClientRect();s=clamp((e.clientX-r.left)/r.width);v=1-clamp((e.clientY-r.top)/r.height);paint(true);};
 area.addEventListener('pointerdown',e=>{area.setPointerCapture(e.pointerId);pick(e);});
 area.addEventListener('pointermove',e=>{if(area.hasPointerCapture(e.pointerId))pick(e);});
 area.addEventListener('keydown',e=>{const step=e.shiftKey?.1:.02,keys={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,step],ArrowDown:[0,-step]};if(!keys[e.key])return;e.preventDefault();s=clamp(s+keys[e.key][0]);v=clamp(v+keys[e.key][1]);paint(true);});
 hue.addEventListener('input',()=>{h=Number(hue.value);paint(true);});
 hex.addEventListener('input',()=>{const text=hex.value.trim();if(/^#?[0-9a-f]{6}$/i.test(text)){[h,s,v]=hexToHsv(text.startsWith('#')?text:'#'+text);paint(true);}});
 hex.addEventListener('blur',()=>{hex.value=current;});
 // Right-click the hex field: Copy puts the colour on the clipboard, Paste takes a #rrggbb (or rrggbb) from it.
 const menu=doc.createElement('div');menu.className='menu xrb-color-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Color value');menu.hidden=true;
 menu.innerHTML='<button type="button" role="menuitem" data-color-menu="copy">Copy</button><button type="button" role="menuitem" data-color-menu="paste">Paste</button>';
 pop.append(menu);
 const hideMenu=()=>{menu.hidden=true;};
 hex.addEventListener('mousedown',e=>{if(e.button===2)e.preventDefault();});
 hex.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();menu.hidden=false;positionFloating(menu,{x:e.clientX,y:e.clientY});menu.querySelector('button').focus();});
 menu.addEventListener('click',async e=>{const action=e.target.closest('[data-color-menu]')?.dataset.colorMenu;if(!action)return;hideMenu();
  if(action==='copy'){await doc.defaultView.navigator.clipboard?.writeText(current).catch(()=>{});hex.focus();return;}
  // A picker whose colour is saved to the panel passes `paused`: Paste then starts no clipboard read while the panel is away, so a slow read cannot land after it returns.
  if(paused())return;
  const text=String(await doc.defaultView.navigator.clipboard?.readText().catch(()=>'')??'').trim();
  if(/^#?[0-9a-f]{6}$/i.test(text)){[h,s,v]=hexToHsv(text.startsWith('#')?text:'#'+text);paint(true);hex.value=current;}hex.focus();});
 menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hideMenu();hex.focus();}});
 pop.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target))hideMenu();});
 const outside=e=>{if(!pop.contains(e.target)&&!anchor.contains(e.target))close();};
 const key=e=>{if(e.key==='Escape'||e.key==='Enter'&&e.target===hex){e.preventDefault();close();anchor.focus();}};
 doc.addEventListener('pointerdown',outside,true);pop.addEventListener('keydown',key);
 function close(){if(activeColor?.pop!==pop)return;activeColor=null;doc.removeEventListener('pointerdown',outside,true);pop.remove();onClose(current);}
 activeColor={pop,anchor,close};paint(false);openFloating(pop,{anchor,align,focus:false});area.focus();
 return activeColor;
}
