// XR Build interactive design-system components. Framework-neutral and state-model agnostic.
import {inReactRoot,enhancesInReact} from '../shared/react-root.js';
export {installOverlayScrollbars} from './enhancers/scrollbars.js';
export {installWorkspaceLayout} from './enhancers/workspace-layout.js';
import { enhanceRange } from './enhancers/range-control.js';
import { installTabReorder } from './enhancers/tab-reorder.js';
import { enhanceNumberControl, installControlStyles, positionPicker } from './enhancers/dom-controls.js';
export function mountPositionPicker(slot, value, onChange) { installControlStyles(slot.ownerDocument,'xrb',false); const picker=positionPicker(slot.ownerDocument,value,onChange,{prefix:'xrb',hideLabel:true,portal:true,fullWidth:true,place:(list,button)=>positionFloating(list,{anchor:button,gap:6})}); slot.append(picker.element); return picker; }
export { enhanceRange, refreshRange, installRanges } from './enhancers/range-control.js';
const controllers=new WeakMap();
const icons=Object.freeze({
 transform:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 9.5v-8m-2 2 2-2 2 2M8 9.5l6 3m-2.5 1 2.5-1-.5-2.5M8 9.5l-6 3m.5-2.5L2 12.5l2.5 1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 eye:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M1.5 8s2.5-4.5 6.5-4.5 6.5 4.5 6.5 4.5-2.5 4.5-6.5 4.5S1.5 8 1.5 8Z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
 layers:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"><path d="M8 1.75 14.25 5 8 8.25 1.75 5Z"/><path d="m1.75 8 6.25 3.25L14.25 8"/><path d="m1.75 11 6.25 3.25L14.25 11"/></g></svg>',
 screen:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2.5 3h11a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM5.5 14h5M8 11.5V14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 hand:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M5.5 8V4a1 1 0 0 1 2 0V2.5a1 1 0 0 1 2 0v1a1 1 0 0 1 2 0V5a1 1 0 0 1 2 0v4.5c0 3-1.7 5-4.5 5H8c-1.5 0-2.3-.6-3.2-1.8L2.5 9.2c-1.1-1.4.4-2.5 1.5-1.6L5.5 9m2-5v3m2-3.5V7m2-2v2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 terminal:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="1.75" y="3" width="12.5" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="m5 6 2 2-2 2m4 0h2.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 folder:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path transform="translate(0 -1)" d="M1.75 4.25h4l1.5 1.5h7v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 settings:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6.7 2.1h2.6l.4 1.5c.4.2.8.4 1.1.7l1.5-.4 1.3 2.2-1.1 1.1v1.6l1.1 1.1-1.3 2.2-1.5-.4c-.3.3-.7.5-1.1.7l-.4 1.5H6.7l-.4-1.5c-.4-.2-.8-.4-1.1-.7l-1.5.4-1.3-2.2 1.1-1.1V7.2L2.4 6.1l1.3-2.2 1.5.4c.3-.3.7-.5 1.1-.7l.4-1.5Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
 rewind:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 3v10M13 3.5 6 8l7 4.5Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 open:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M6.5 3.5h-3a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 play:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m5 3 7 5-7 5Z" fill="currentColor"/></svg>',
 pause:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 3h2v10H4zm6 0h2v10h-2z" fill="currentColor"/></svg>',
 stop:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor"/></svg>',
 search:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.4 10.4 14 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
 close:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>','arrow-down':'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 3v9.5M3.75 8.5 8 12.75 12.25 8.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 grip:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="6" r="1"/><circle cx="8" cy="6" r="1"/><circle cx="12" cy="6" r="1"/><circle cx="4" cy="10" r="1"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="10" r="1"/></g></svg>',
 presets:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h1.5m3 0H14M2 8h7.5m3 0H14M2 12h3.5m3 0H14"/><circle cx="5" cy="4" r="1.5"/><circle cx="11" cy="8" r="1.5"/><circle cx="7" cy="12" r="1.5"/></g></svg>',
 check:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 more:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.25" fill="currentColor"/><circle cx="8" cy="8" r="1.25" fill="currentColor"/><circle cx="12.5" cy="8" r="1.25" fill="currentColor"/></svg>',
 'more-vertical':'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="3.5" r="1.25" fill="currentColor"/><circle cx="8" cy="8" r="1.25" fill="currentColor"/><circle cx="8" cy="12.5" r="1.25" fill="currentColor"/></svg>',plus:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
 code:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 2.5h-.75c-1 0-1.5.5-1.5 1.5v2.25c0 1-.5 1.5-1.5 1.5 1 0 1.5.5 1.5 1.5V12c0 1 .5 1.5 1.5 1.5H6M10 2.5h.75c1 0 1.5.5 1.5 1.5v2.25c0 1 .5 1.5 1.5 1.5-1 0-1.5.5-1.5 1.5V12c0 1-.5 1.5-1.5 1.5H10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 copy:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="5" y="4" width="8" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3 11H2V2h8v1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 pencil:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M10.75 2.75 13.25 5.25 5.5 13H3v-2.5ZM9.25 4.25l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 trash:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 4h10M6 4V2.75h4V4m2 0-.6 9H4.6L4 4m2.5 2.5v4m3-4v4" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 camera:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 4.5h2l1-1.5h6l1 1.5h2v8H2z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="8.5" r="2.25" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
 refresh:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M13 8a5 5 0 0 1-8.6 3.5M3 8a5 5 0 0 1 8.6-3.5M11.6 2v2.5H9.1M4.4 14v-2.5h2.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',reset:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2M3.5 2.5v2.8h2.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 fullscreen:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 2H2v4M10 2h4v4M2 10v4h4M14 10v4h-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 'exit-fullscreen':'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 6h4V2M14 6h-4V2M2 10h4v4M14 10h-4v4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 sidebar:'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.25 2.75v10.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
 'sidebar-open':'<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.25 2.75h2.5a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5h-2.5Z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
 'play-circle':'<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11.25 9.25v9.5L18.75 14Z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
 'check-circle':'<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="none" stroke="currentColor" stroke-width="2"/><path d="m8.5 14 4 4 7-8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 'error-circle':'<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="none" stroke="currentColor" stroke-width="2"/><path d="m9.5 9.5 9 9m0-9-9 9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
 power:'<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 3.5v9.5"/><path d="M8.26 7.31A10 10 0 1 0 19.74 7.31"/></g></svg>'
});
export function iconSvg(name){const icon=icons[name];if(!icon)throw new Error(`Unknown icon: ${name}`);return icon;}
// A shown floating element (menu, dropdown list, colour popover) paints in the top layer, above the overlay scrollbars
// and every other panel layer; shown again it comes to the front, unless it holds the focus (a move while it is in use).
export function raiseFloating(element){if(typeof element?.showPopover!=='function'||element.hidden)return element;if(!element.hasAttribute('popover'))element.setAttribute('popover','manual');/* The browser's popover box (inset 0, auto margins) would centre it in the space left of its left/top: it is placed by left/top alone. */element.style.right='auto';element.style.bottom='auto';element.style.margin='0';try{const open=element.matches(':popover-open');if(open&&element.contains(element.ownerDocument.activeElement))return element;if(open)element.hidePopover();element.showPopover();element.ownerDocument.dispatchEvent(new Event('xrb-layer-open'));}catch{}return element;}
export function positionFloating(element,{x=0,y=0,anchor=null,gap=6,align='start'}={}){raiseFloating(element);element.style.left='0';element.style.top='0';const box=element.getBoundingClientRect();if(anchor){const rect=anchor.getBoundingClientRect();x=align==='end'?rect.right-box.width:rect.left;y=rect.bottom+gap;if(y+box.height>innerHeight-8)y=Math.max(8,rect.top-box.height-gap);}element.style.left=`${Math.max(8,Math.min(x,innerWidth-box.width-8))}px`;element.style.top=`${Math.max(8,Math.min(y,innerHeight-box.height-8))}px`;return element;}
export function openFloating(element,options={}){element.hidden=false;positionFloating(element,options);if(options.focus!==false)element.querySelector('[role="menuitem"]:not(:disabled):not([hidden]),button:not(:disabled):not([hidden]):not(.xrb-swatch):not(.swatch)')?.focus();return element;}
export function resumeAnimations(root=document){const elements=[];if(root instanceof Element&&root.dataset.xrbAnimationElapsed!==undefined)elements.push(root);elements.push(...root.querySelectorAll?.('[data-xrb-animation-elapsed]')??[]);for(const element of elements){const elapsed=Math.max(0,Number(element.dataset.xrbAnimationElapsed)||0);element.style.animationDelay=`-${elapsed}ms`;delete element.dataset.xrbAnimationElapsed;}return elements;}
export function installIcons(root=document){const render=element=>{if(inReactRoot(element))return;const name=element.dataset.appIcon??element.dataset.xrbIcon;if(name)element.innerHTML=iconSvg(name);};const apply=node=>{if(node instanceof Element)render(node);node.querySelectorAll?.('[data-app-icon],[data-xrb-icon]').forEach(render);};apply(root);const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node instanceof Element)apply(node);});observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true});return()=>observer.disconnect();}
let tooltipSequence=0;
export function installTooltips(root=document){
 const tooltip=document.createElement('div');
 tooltip.className='xrb-tooltip';tooltip.role='tooltip';tooltip.id=`xrb-tooltip-${++tooltipSequence}`;
 if(typeof tooltip.showPopover==='function')tooltip.setAttribute('popover','manual');
 let owner=null,timer=null;
 // Frame titles name embedded documents, not hover hints. Keep those accessibility semantics.
 const normalize=element=>{
  if(!(element instanceof Element)||!element.hasAttribute('title')||element.matches('iframe,frame')||inReactRoot(element))return;
  element.setAttribute('data-xrb-tooltip-title',element.getAttribute('title'));
  element.removeAttribute('title');
 };
 const scan=node=>{normalize(node);node.querySelectorAll?.('[title]').forEach(normalize);};
 // data-no-tooltip keeps an element's accessible name without a hover hint.
 const targetOf=target=>{const element=target.closest?.('[data-tooltip],[data-xrb-tooltip-title],button[aria-label],a[aria-label]');return element&&!element.closest('[data-no-tooltip]')?element:null;};
 const messageOf=element=>element.getAttribute('data-tooltip')??element.getAttribute('data-xrb-tooltip-title')??element.getAttribute('aria-label')??'';
 const chipsOf=element=>{
  try{const list=JSON.parse(element.getAttribute('data-tooltip-chips')??'null');
   return Array.isArray(list)&&list.length&&list.length<=64?list.map(chip=>({label:String(chip?.label??'').slice(0,120),className:String(chip?.className??'state').split(/\s+/).filter(name=>/^[a-z][a-z0-9-]*$/.test(name)&&name!=='is-overflow').join(' ')||'state'})):null;}
  catch{return null;}
 };
 const describe=element=>{
  const ids=new Set((element.getAttribute('aria-describedby')??'').split(/\s+/).filter(Boolean));
  ids.add(tooltip.id);element.setAttribute('aria-describedby',[...ids].join(' '));
 };
 const hide=()=>{
  clearTimeout(timer);timer=null;
  if(owner){const ids=(owner.getAttribute('aria-describedby')??'').split(/\s+/).filter(id=>id&&id!==tooltip.id);if(ids.length)owner.setAttribute('aria-describedby',ids.join(' '));else owner.removeAttribute('aria-describedby');}
  owner=null;
  if(typeof tooltip.hidePopover==='function'&&tooltip.matches(':popover-open'))tooltip.hidePopover();
  tooltip.remove();
 };
 const place=()=>{
  const anchor=owner.querySelector('[data-tooltip-anchor]')??owner,rect=anchor.getBoundingClientRect(),gap=7;
  tooltip.style.left='0';tooltip.style.top='0';
  // A tooltip of chips shrinks to its widest wrapped row (a wrapping box would keep its whole cap) and stays inside the
  // card it belongs to as well as the window, under its anchor and shifted left near the edge.
  const chipTip=tooltip.classList.contains('xrb-tooltip-chips');
  tooltip.style.width='';
  if(chipTip&&tooltip.children.length){
   const kids=[...tooltip.children].map(kid=>kid.getBoundingClientRect()),style=getComputedStyle(tooltip),edges=['Left','Right'].reduce((sum,side)=>sum+parseFloat(style[`padding${side}`])+parseFloat(style[`border${side}Width`]),0);
   tooltip.style.width=`${Math.ceil(Math.max(...kids.map(r=>r.right))-Math.min(...kids.map(r=>r.left)))+(style.boxSizing==='border-box'?edges:0)}px`;
  }
  const width=tooltip.offsetWidth,height=tooltip.offsetHeight,area=chipTip?owner.closest('.card')?.getBoundingClientRect():null;
  const minLeft=Math.max(8,area?area.left:8),maxLeft=Math.min(innerWidth-8,area?area.right:innerWidth-8)-width;
  tooltip.style.left=`${Math.max(minLeft,Math.min(rect.left+(rect.width-width)/2,maxLeft))}px`;
  tooltip.style.top=`${rect.bottom+gap+height<=innerHeight-8?rect.bottom+gap:Math.max(8,rect.top-height-gap)}px`;
 };
 const reveal=()=>{
  if(!owner?.isConnected||!root.contains(owner)||owner.closest('[hidden]')){hide();return;}
  const message=messageOf(owner);if(!message.trim()){hide();return;}
  // data-tooltip-chips (a JSON list of {label, className}) shows the labels as the same chips as the page's, in order;
  // data-tooltip stays the text for everything else (and the accessible description).
  const chips=chipsOf(owner),content=chips?`chips:${owner.getAttribute('data-tooltip-chips')}`:`text:${message}`;
  if(tooltip.dataset.content!==content){
   tooltip.dataset.content=content;tooltip.classList.toggle('xrb-tooltip-chips',!!chips);
   if(chips)tooltip.replaceChildren(...chips.map(chip=>{const element=document.createElement('span');element.className=chip.className;element.textContent=chip.label;return element;}));
   else tooltip.textContent=message;
  }
  if(!tooltip.isConnected){
   (owner.closest('dialog[open]')??document.body).append(tooltip);
   if(typeof tooltip.showPopover==='function')tooltip.showPopover();
   describe(owner);
  }
  place();
 };
 const show=(element,delay=250)=>{
  if(owner===element)return;
  hide();if(!element)return;
  normalize(element);if(!messageOf(element).trim())return;
  owner=element;timer=setTimeout(reveal,delay);
 };
 const enter=event=>{if(event.pointerType==='touch')return;scan(event.target);const target=targetOf(event.target);if(target&&root.contains(target))show(target);};
 const leave=event=>{if(owner&&owner.contains(event.target)&&!owner.contains(event.relatedTarget))hide();};
 let keyboard=false;const keyed=event=>{if(event.key==='Tab'||event.key.startsWith('Arrow'))keyboard=true;},pointed=()=>{keyboard=false;};addEventListener('keydown',keyed,true);addEventListener('pointerdown',pointed,true);const focus=event=>{scan(event.target);const target=targetOf(event.target);if(target&&root.contains(target)&&keyboard&&target.matches(':focus-visible'))show(target,0);};
 const key=event=>{if(event.key==='Escape')hide();};
 scan(root);
 const observer=new MutationObserver(records=>{
  for(const record of records){if(record.type==='attributes')normalize(record.target);else for(const node of record.addedNodes)scan(node);}
  if(owner&&!owner.isConnected)hide();
  else if(owner&&tooltip.isConnected)reveal();
 });
 observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true,attributes:true,attributeFilter:['title','data-tooltip','data-xrb-tooltip-title','aria-label','hidden']});
 root.addEventListener('pointerover',enter,true);root.addEventListener('pointerout',leave,true);root.addEventListener('focusin',focus);root.addEventListener('focusout',hide);root.addEventListener('pointerdown',hide,true);root.addEventListener('keydown',key);root.addEventListener('close',hide,true);addEventListener('scroll',hide,true);addEventListener('resize',hide);
 return()=>{observer.disconnect();hide();root.removeEventListener('pointerover',enter,true);root.removeEventListener('pointerout',leave,true);root.removeEventListener('focusin',focus);removeEventListener('keydown',keyed,true);removeEventListener('pointerdown',pointed,true);root.removeEventListener('focusout',hide);root.removeEventListener('pointerdown',hide,true);root.removeEventListener('keydown',key);root.removeEventListener('close',hide,true);removeEventListener('scroll',hide,true);removeEventListener('resize',hide);};
}
/**
 * A tab's notification dot, the presets icon's small dot at the top-right of the tab's text label or icon. `tone` is
 * 'neutral' or 'warning' (the Prerequisite chip's amber), or null to clear it; `label` is announced with the tab.
 */
export function setTabDot(tab,tone,label=''){if(!tab)return;if(!tone){delete tab.dataset.dot;tab.removeAttribute('aria-description');return;}if(!tab.querySelector(':scope > .xrb-tab-label, :scope > .xrb-tab-icon')){const text=tab.ownerDocument.createElement('span');text.className='xrb-tab-label';text.append(...tab.childNodes);tab.append(text);}tab.dataset.dot=tone;if(label)tab.setAttribute('aria-description',label);else tab.removeAttribute('aria-description');}
export function installTabs(root=document){
 // Every tab strip can be reordered by dragging its tabs; the order is remembered per page and strip.
 const offReorder=installTabReorder(root);
 const selector='[role="tablist"],.xrb-tabs[data-xrb-tabs-search]',mounted=new Map(),positions=new Map();
 const selection=list=>{if(!list.clientWidth)return null;if(list.hasAttribute('data-xrb-tabs-search'))return{left:0,width:list.clientWidth,value:'search'};const tab=list.querySelector('[role="tab"][aria-selected="true"]');return tab&&!tab.hidden?{left:tab.offsetLeft,width:tab.offsetWidth,value:tab.dataset.view??tab.dataset.tab??tab.dataset.surface??(tab.id||Array.from(list.querySelectorAll('[role="tab"]')).indexOf(tab))}:null;};
 const remember=list=>{const current=selection(list),key=list.dataset.xrbTabsId;if(current&&key&&list.isConnected&&current.width)positions.set(key,current);};
 const mount=list=>{if(mounted.has(list)||inReactRoot(list)&&!enhancesInReact(list))return;list.setAttribute('data-xrb-tabs-enhanced','');const indicator=document.createElement('span');indicator.className='xrb-tab-indicator';indicator.setAttribute('aria-hidden','true');list.append(indicator);const key=list.dataset.xrbTabsId,previous=key?positions.get(key):null;
  let selectedValue=previous?.value??null;
  const sync=()=>{
   const current=selection(list);
   if(!current){if(!indicator.hidden)indicator.hidden=true;indicator.classList.remove('is-ready');selectedValue=null;if(key)positions.delete(key);return;}
   const changed=selectedValue!==null&&selectedValue!==current.value;
   const width=`${current.width}px`,transform=`translateX(${current.left}px)`;
   if(indicator.hidden||indicator.style.width!==width||indicator.style.transform!==transform){
    // Layout/re-entry is not a tab change: snap before enabling subsequent selection transitions.
    if(!changed)indicator.classList.remove('is-ready');
    indicator.hidden=false;indicator.style.width=width;indicator.style.transform=transform;
    if(!changed){void indicator.offsetWidth;indicator.classList.add('is-ready');}
   }
   selectedValue=current.value;if(key)positions.set(key,current);
  };
  const current=selection(list),transitioning=!!(previous&&current&&previous.value!==current.value);let entering=transitioning;if(transitioning){indicator.style.width=`${previous.width}px`;indicator.style.transform=`translateX(${previous.left}px)`;void indicator.offsetWidth;requestAnimationFrame(()=>{indicator.classList.add('is-ready');entering=false;sync();});}else{sync();}
  const observedSync=()=>{if(!entering)sync();};const mutation=new MutationObserver(observedSync);mutation.observe(list,{subtree:true,attributes:true,attributeFilter:['aria-selected','hidden','disabled']});const resize=new ResizeObserver(observedSync);resize.observe(list);list.querySelectorAll('[role="tab"]').forEach(item=>resize.observe(item));const dispose=()=>{remember(list);mutation.disconnect();resize.disconnect();indicator.remove();list.removeAttribute('data-xrb-tabs-enhanced');mounted.delete(list);};mounted.set(list,dispose);
 };
 const apply=node=>{if(node instanceof Element&&node.matches(selector))mount(node);node.querySelectorAll?.(selector).forEach(mount);};
 const remove=node=>{if(node instanceof Element&&mounted.has(node))mounted.get(node)();node.querySelectorAll?.(selector).forEach(list=>mounted.get(list)?.());};
 const pendingHeights=new Map(),animatedCards=new Set();
 const captureHeight=event=>{
  if(event.type==='keydown'&&!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  const tab=event.target.closest?.('[role="tab"]'),list=tab?.closest('[role="tablist"]');if(!list||!mounted.has(list)||tab.disabled)return;
  // A strip whose owner eases the card itself (the app's workflow card, redrawn from its model) opts out, so the card is not eased twice.
  if(list.hasAttribute('data-panel-height-managed'))return;
  const card=list.closest('.xrb-card,.card,.xrb-workspace-sidebar');if(!card||pendingHeights.has(card))return;
  const beforeHeight=card.getBoundingClientRect().height;
  // A frame callback runs after native event dispatch, unlike a microtask between capture/target listeners.
  const frame=requestAnimationFrame(()=>{pendingHeights.delete(card);if(!card.isConnected)return;
   const duration=transitionPanelHeight(card,()=>{},{selector:':scope',beforeHeight,onFinish:()=>animatedCards.delete(card)});if(duration)animatedCards.add(card);
  });pendingHeights.set(card,frame);
 };
 root.addEventListener('click',captureHeight,true);root.addEventListener('keydown',captureHeight,true);
 apply(root);const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.removedNodes)remove(node);for(const record of records)for(const node of record.addedNodes)if(node instanceof Element)apply(node);});observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true});return()=>{offReorder();observer.disconnect();root.removeEventListener('click',captureHeight,true);root.removeEventListener('keydown',captureHeight,true);for(const frame of pendingHeights.values())cancelAnimationFrame(frame);pendingHeights.clear();for(const card of animatedCards)panelHeightTransitions.get(card)?.();animatedCards.clear();[...mounted.values()].reverse().forEach(dispose=>dispose());};
}
const revealAnimations=new WeakMap();
export function setRevealed(element,visible,{elapsed=0}={}){const next=visible?'1':'0';if(element.dataset.xrbRevealed===next)return;element.dataset.xrbRevealed=next;revealAnimations.get(element)?.cancel();revealAnimations.delete(element);if(matchMedia('(prefers-reduced-motion: reduce)').matches||element.closest('[data-page-pending]')){element.style.removeProperty('overflow');element.hidden=!visible;return;}if(visible)element.hidden=false;else if(element.hidden)return;const height=element.getBoundingClientRect().height,frames=visible?[{height:'0px',opacity:0,transform:'translateY(-6px)'},{height:`${height}px`,opacity:1,transform:'translateY(0)'}]:[{height:`${height}px`,opacity:1,transform:'translateY(0)'},{height:'0px',opacity:0,transform:'translateY(-6px)'}];element.style.overflow='hidden';const animation=element.animate(frames,{duration:180,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'});animation.currentTime=Math.max(0,Math.min(180,Number(elapsed)||0));revealAnimations.set(element,animation);void animation.finished.catch(()=>{}).then(()=>{if(revealAnimations.get(element)!==animation)return;revealAnimations.delete(element);element.style.removeProperty('overflow');animation.cancel();if(element.dataset.xrbRevealed==='0')element.hidden=true;});}
export function stabilizePanelHeight(root,{selector=':scope > .card'}={}){[...root.querySelectorAll(selector)].forEach(element=>element.style.removeProperty('min-height'));}
const panelHeightTransitions=new WeakMap();
/** A motion token's value from the page's design tokens; 0 ms and the browser's own easing where the page has none. */
const tokenValue=name=>typeof getComputedStyle==='function'&&typeof document!=='undefined'?getComputedStyle(document.documentElement).getPropertyValue(name).trim():'';
const tokenMs=name=>{const raw=tokenValue(name),number=parseFloat(raw);return Number.isFinite(number)?(raw.endsWith('ms')?number:number*1000):0;};
export function transitionPanelHeight(root,render,{selector=':scope > .card',duration=tokenMs('--xrb-duration-medium'),beforeHeight=null,onFinish=()=>{}}={}){
 const elements=()=>selector===':scope'?[root]:[...root.querySelectorAll(selector)];
 const before=elements().map(element=>({className:element.className,height:beforeHeight??element.getBoundingClientRect().height}));
 render();const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;let animated=false;
 elements().forEach((element,index)=>{
  const previous=before[index];panelHeightTransitions.get(element)?.();element.style.removeProperty('min-height');
  const target=element.getBoundingClientRect().height;
  if(reduced||!previous||previous.className!==element.className||Math.abs(previous.height-target)<1)return;
  animated=true;const transition=element.style.transition,height=element.style.height,overflow=element.style.overflow;let frame=null,timer=null;
  const finish=()=>{cancelAnimationFrame(frame);clearTimeout(timer);element.style.removeProperty('height');element.style.removeProperty('overflow');if(height)element.style.height=height;if(overflow)element.style.overflow=overflow;element.style.transition=transition;element.removeAttribute('data-xrb-height-animating');panelHeightTransitions.delete(element);onFinish(element);};
  panelHeightTransitions.set(element,finish);element.setAttribute('data-xrb-height-animating','');element.style.transition='none';element.style.height=`${previous.height}px`;element.style.overflow='hidden';void element.offsetHeight;
  frame=requestAnimationFrame(()=>{element.style.transition=`height ${duration}ms ${tokenValue('--xrb-ease-emphasized')||'ease'}`;element.style.height=`${target}px`;timer=setTimeout(finish,duration);});
 });return animated?duration:0;
}
export function emojiFavicon(emoji,filter=''){const style=filter?` style="filter:${filter}"`:'';const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text y="50" x="32" text-anchor="middle" font-size="50"${style}>${emoji}</text></svg>`;return`data:image/svg+xml,${encodeURIComponent(svg)}`;}
export function setPageIdentity(product,emoji,filter=''){document.title=`XR Build · ${product}`;let link=document.querySelector('link[rel="icon"]');if(!link){link=document.createElement('link');link.rel='icon';document.head.append(link);}link.href=emojiFavicon(emoji,filter);}
export function updateRebuildChip(chip,status,readyLabel=''){const active=!!status.componentsNeedRebuild||!status.exists||status.outdated;chip.className=`chip ${active?'rebuild':'good'}`;chip.textContent=active?'Rebuild':readyLabel;chip.title=status.componentsNeedRebuild?'Rebuild needed':!status.exists?'Rebuild required':status.outdated?'Rebuild available':'';chip.hidden=!active;return active;}
export function updateRestartChip(chip,outdated){const active=!!outdated;chip.className='chip warn';chip.textContent='Restart';chip.title='Restart available';chip.hidden=!active;return active;}
/** Shared field wrapper: callers supply trusted label/control HTML; user hint/error copy is escaped here. */
export function renderField(labelHtml,controlHtml,{hint='',error='',tag='label'}={}) {
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // tag:'div' groups several controls whose own labels name them, so hovering one never highlights another.
  return `<${tag} class="xrb-field-label">${labelHtml}${controlHtml}${hint?`<span class="xrb-help">${escape(hint)}</span>`:''}${error?`<span class="xrb-help field-error">${escape(error)}</span>`:''}</${tag}>`;
}
/** Progress sits after a dialog's title in brackets as the current step of the total, (2/5), as builds and Preparing workspace show it;
 * never an elapsed time or a percentage, and nothing when the total is unknown. */
/** A switch with its two positions named on its sides: `off` on the left and `on` on the right, both in one fixed muted style (the switch shows the state). `reversed` mirrors the control so the on position and its label sit on the left (e.g. 2D | 3D where 2D is on). */
export function switchWithSides(inputHtml,{off='',on='',reversed=false}={}){const text=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);const side=(which,label)=>label?`<span class="xrb-switch-side" data-side="${which}" aria-hidden="true">${text(label)}</span>`:'';const[left,right]=reversed?[side('on',on),side('off',off)]:[side('off',off),side('on',on)];return`<span class="xrb-switch xrb-switch-sides${reversed?' xrb-switch-reversed':''}">${left}${inputHtml}${right}</span>`;}
export function progressLabel(progress){const at=progress?.at,total=progress?.total;return Number.isInteger(at)&&Number.isInteger(total)&&total>0&&at>=1&&at<=total?`(${at}/${total})`:'';}
/** The latest `Step X of Y: name` line a job logged (core counts declared install steps that way), or null. */
export function stepProgress(lines=[]){for(let i=lines.length-1;i>=0;i--){const match=/^Step (\d+) of (\d+): ([a-z][a-z0-9-]*)$/.exec(String(lines[i]));if(match)return{at:Number(match[1]),total:Number(match[2]),step:match[3]};}return null;}
export function setProgressTitle(title,text,progress=null){const label=progressLabel(progress);title.textContent=text;if(!label)return;const value=title.ownerDocument.createElement('span');value.className='xrb-title-progress';value.textContent=label;title.append(' ',value);}
export function sentenceText(value){let text=String(value??'').trim();if(!text)return'';text=text.replace(/\p{L}/u,letter=>letter.toLocaleUpperCase());text=text.replace(/[.!?…,;:]*$/u,'')+'.';return text;}
function normalizeHelp(element){if(inReactRoot(element))return;const next=sentenceText(element.textContent);if(element.textContent!==next)element.textContent=next;}
export function enhanceHelpText(root=document){const apply=node=>{if(node instanceof Element&&node.matches('.xrb-help'))normalizeHelp(node);node.querySelectorAll?.('.xrb-help').forEach(normalizeHelp);};apply(root);const observer=new MutationObserver(records=>{for(const record of records){if(record.type==='characterData')apply(record.target.parentElement);else for(const node of record.addedNodes)if(node instanceof Element)apply(node);}});observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true,characterData:true});return()=>observer.disconnect();}
export function setFieldError(input,message=''){if(!(input instanceof HTMLInputElement||input instanceof HTMLSelectElement||input instanceof HTMLTextAreaElement))return null;const control=input.closest('.dropdown,.xrb-number-control')??input,button=control.querySelector?.('.dropdown-btn'),invalid=!!message;if(invalid){input.setAttribute('aria-invalid','true');button?.setAttribute('aria-invalid','true');}else{input.removeAttribute('aria-invalid');button?.removeAttribute('aria-invalid');}let error=control.nextElementSibling?.matches?.('.xrb-help.field-error')?control.nextElementSibling:null;if(!invalid){error?.remove();return null;}if(!error){error=document.createElement('span');error.className='xrb-help field-error';control.after(error);}error.textContent=message;return error;}
/** Find the same focus target in a rebuilt form, including controls added by the field enhancements. */
export function fieldFocusSelector(active) {
  if (active.id) return `#${CSS.escape(active.id)}`;
  // A card's fold chevron has no id or name: its collapse name, one per card, finds it again.
  if (active.dataset.collapse) return `[data-collapse="${CSS.escape(active.dataset.collapse)}"]`;
  const step = active.dataset.numberStep;
  const field = step ? active.closest('.xrb-number-control')?.querySelector('input[type="number"]')
    : active.type === 'range' && !active.name ? active.closest('.xrb-field-label')?.querySelector('input[type="number"]')
    : active.closest('.dropdown')?.querySelector('input[name]') ?? active;
  if (!field?.name) return;
  const named = `[name="${CSS.escape(field.name)}"]`;
  if (step) return `.xrb-number-control:has(${named}) [data-number-step="${CSS.escape(step)}"]`;
  if (active.type === 'range' && !active.name) return `.xrb-field-label:has(${named}) input[type="range"]`;
  if (active.matches('.dropdown-btn')) return `.dropdown:has(${named}) .dropdown-btn`;
  return named;
}
function numberLabel(input){return input.getAttribute('aria-label')||input.closest('label')?.childNodes[0]?.textContent?.trim()||input.name||input.id||'value';}
export function enhanceNumberInput(input){if(!(input instanceof HTMLInputElement)||input.type!=='number'||inReactRoot(input))return()=>{};return enhanceNumberControl(input,{prefix:'xrb',label:numberLabel(input),delegated:true});}
export function installNumberSteppers(root=document){const disposers=[],apply=node=>{if(node instanceof HTMLInputElement&&node.type==='number')disposers.push(enhanceNumberInput(node));node.querySelectorAll?.('input[type="number"]').forEach(input=>disposers.push(enhanceNumberInput(input)));};apply(root);const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node instanceof Element)apply(node);});observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true});const click=event=>{const button=event.target.closest?.('[data-number-step]');if(!button||!root.contains(button))return;const input=button.closest('.xrb-number-control')?.querySelector('input[type="number"]');if(!input||input.disabled)return;button.dataset.numberStep==='up'?input.stepUp():input.stepDown();input.dispatchEvent(new Event('change',{bubbles:true}));};root.addEventListener('click',click);return()=>{observer.disconnect();root.removeEventListener('click',click);disposers.splice(0).reverse().forEach(dispose=>dispose());};}

const optionLabel=(owner,value)=>{const labels=owner.dataset.labels?JSON.parse(owner.dataset.labels):null;return labels?.[value]??(!value?(owner.dataset.default||'Default'):owner.dataset.raw?value:value[0]?.toUpperCase()+value.slice(1));};
function adapter(owner){
  const select=owner.querySelector('select[data-xrb-select]');
  if(select)return{multiple:false,options:()=>[...select.options].map((o,i)=>({value:o.value,label:o.textContent||o.label||o.value,disabled:o.disabled,index:i})),value:()=>select.value,set(value){select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));},disabled:()=>select.disabled,restore(value){select.value=value;}};
  const input=owner.querySelector('input');
  const marks=owner.dataset.marks?JSON.parse(owner.dataset.marks):null,details=owner.dataset.details?JSON.parse(owner.dataset.details):null;
  return{multiple:!!owner.dataset.multi,live:owner.dataset.live==='1',hasMarks:!!marks,options:()=>owner.dataset.options.split('|').map((value,index)=>({value,label:optionLabel(owner,value),disabled:unavailableOption(owner,value),index,mark:marks?.[value]??null,detail:details?.[value]??null})),value:()=>input.value,set(value,commit=true){input.value=value;if(commit)input.dispatchEvent(new Event('change',{bubbles:true}));},disabled:()=>owner.querySelector('.dropdown-btn').disabled,restore(value){input.value=value;}};
}
/** An option is disabled when listed in `data-disabled` (`|`-separated) or labelled "… (unavailable)": it keeps its state but cannot be toggled or chosen. */
function unavailableOption(owner,value){return (owner.dataset.disabled?owner.dataset.disabled.split('|').includes(value):false)||/\(unavailable\)$/.test(optionLabel(owner,value)||'');}
/** Option content: an optional semantic status dot (`data-marks` maps values to `ok`, `warn` or `err`) before the label. */
function optionContent(option,reserve=false){const parts=[];if(option.mark||reserve){const dot=document.createElement('span');dot.className=option.mark?`xrb-status-dot ${option.mark}`:'xrb-status-dot placeholder';dot.setAttribute('aria-hidden','true');parts.push(dot);}const text=document.createElement('span');text.className='xrb-option-label';text.textContent=option.label;parts.push(text);if(option.detail){const detail=document.createElement('span');detail.className='xrb-option-detail';detail.textContent=option.detail;parts.push(detail);}return parts;}
let open=null;
function display(owner,a){const button=owner.querySelector('.dropdown-btn'),source=owner.querySelector('select,input'),options=a.options();let label,mark=null,detail=null;if(a.multiple){const selected=new Set(JSON.parse(a.value()||'[]'));const chosen=options.filter(o=>selected.has(o.value));const off=chosen.filter(o=>/\(unavailable\)$/.test(o.label||''));label=owner.dataset.summary||(chosen.length>1?`${chosen.length} selected${off.length?` · ${off.map(o=>o.label).join(', ')}`:''}`:chosen[0]?.label)||'None';}else{const current=options.find(o=>o.value===a.value());label=current?.label||(a.value()&&owner.dataset.labels?JSON.parse(owner.dataset.labels)[a.value()]:'')||owner.dataset.placeholder||'\u00a0';mark=current?.mark??null;detail=current?.detail??null;}const shown=`${mark??''}\0${label}\0${detail??''}`;if(button.dataset.xrbShown!==shown){button.dataset.xrbShown=shown;button.replaceChildren(...optionContent({label,mark,detail}));}if(owner.classList.contains('xrb-select-fit-options')){let sizer=button.querySelector('.xrb-select-sizer');if(!sizer){sizer=document.createElement('span');sizer.className='xrb-select-sizer';sizer.setAttribute('aria-hidden','true');button.append(sizer);}const labels=options.map(o=>o.label).join('\n');if(sizer.textContent!==labels)sizer.textContent=labels;}const disabled=a.disabled();if(button.disabled!==disabled)button.disabled=disabled;if(source?.getAttribute('aria-invalid')==='true')button.setAttribute('aria-invalid','true');else button.removeAttribute('aria-invalid');}
function position(list,owner){const r=owner.getBoundingClientRect();if(!owner.isConnected||r.width<=0||r.height<=0)return false;const fit=owner.classList.contains('xrb-select-fit-options'),end=owner.classList.contains('xrb-select-align-end'),width=fit?Math.min(r.width,Math.max(0,innerWidth-16)):r.width;list.style.minWidth=`${width}px`;list.style.maxWidth=`${Math.max(width,Math.min(fit?innerWidth-16:end?r.right-8:innerWidth-r.left-8,520))}px`;list.style.left=`${Math.max(8,Math.min(end?r.right-list.offsetWidth:r.left,innerWidth-list.offsetWidth-8))}px`;list.style.top=`${r.bottom+4+list.offsetHeight<=innerHeight?r.bottom+4:Math.max(8,r.top-4-list.offsetHeight)}px`;return true;}
function selectedValues(a){return a.multiple?new Set(JSON.parse(a.value()||'[]')):new Set([a.value()]);}
/** Optional `data-groups` maps option values to group titles: a new group starts with a line (after the first) and its title.
 * Optional `data-checked` (`|`-separated) ticks options besides the value, for a picker whose button keeps one label. */
function renderList(state){const selected=selectedValues(state.a);for(const value of (state.owner.dataset.checked||'').split('|'))if(value)selected.add(value);const groups=state.owner.dataset.groups?JSON.parse(state.owner.dataset.groups):null;let group;const items=[];state.a.options().forEach((o,i)=>{const title=groups?.[o.value]??null;if(groups&&title!==group){if(group!==undefined)items.push(Object.assign(document.createElement('hr'),{role:'separator'}));group=title;if(title){const heading=document.createElement('div');heading.className='xrb-option-group';heading.role='presentation';heading.textContent=title;items.push(heading);}}const b=document.createElement('button');b.type='button';b.role='option';b.dataset.i=String(i);if(title)b.setAttribute('aria-label',`${title}: ${o.label}`);const main=document.createElement('span');main.className='xrb-option-main';main.append(...optionContent(o,state.a.hasMarks));b.append(main);b.disabled=o.disabled;b.setAttribute('aria-selected',String(selected.has(o.value)));items.push(b);});state.list.replaceChildren(...items);positionDropdown(state);}
function focusOption(state,preventScroll=false){const buttons=[...state.list.querySelectorAll('[role="option"]:not(:disabled)')];if(!buttons.length)return;state.index=Math.max(0,Math.min(state.index,buttons.length-1));buttons[state.index].focus({preventScroll});}
/** Floating layers inside a fullscreen element must live in it; the browser shows nothing else while fullscreen. */
/** Where a list or popover for `owner` attaches: a modal dialog and a fullscreen element sit in the browser's top layer, above anything attached to the body. */
export function floatingHost(owner){const modal=owner.closest?.('dialog:modal');if(modal)return modal;const full=owner.ownerDocument.fullscreenElement;return full&&full.contains(owner)?full:owner.ownerDocument.body;}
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
// Stable logical identity lets an open menu survive a form rerender without committing to a detached input.
function dropdownIdentity(owner){
 const control=owner.querySelector('input,select'),form=owner.closest('form');
 return{document:owner.ownerDocument,form,formId:form?.id,scope:form?.dataset.dropdownScope,name:control?.name,id:control?.id,ownerId:owner.id};
}
function liveDropdownOwner(owner,identity){
 if(owner.isConnected&&owner.getBoundingClientRect().width>0)return owner;
 let form=identity.form?.isConnected?identity.form:identity.formId?identity.document.getElementById(identity.formId):null;
 if(form&&form.dataset.dropdownScope!==identity.scope)return null;
 const source=form?[...form.querySelectorAll('input,select')].find(input=>identity.name?input.name===identity.name:identity.id&&input.id===identity.id):null;
 const next=source?.closest('.dropdown')??(!identity.form&&(identity.ownerId?identity.document.getElementById(identity.ownerId):identity.id?identity.document.getElementById(identity.id)?.closest('.dropdown'):null));
 return next?.isConnected&&next.getBoundingClientRect().width>0?next:null;
}
function syncDropdownOwner(state){
 const owner=liveDropdownOwner(state.owner,state.identity);
 if(!owner)return false;
 if(owner!==state.owner){
  const draft=state.a.live?state.draft:state.a.value(),changed=state.changed,live=state.a.live;
  state.owner=owner;state.a=adapter(owner);
  if(!live)state.original=state.a.value();
  if(live||changed)state.a.restore(draft);
  state.changed=state.a.value()!==state.original;
  owner.querySelector('.dropdown-btn').setAttribute('aria-expanded','true');
  const host=floatingHost(owner);if(state.list.parentElement!==host)host.append(state.list);
  display(owner,state.a);state.rebound=true;
 }
 return !state.a.disabled();
}
function positionDropdown(state){
 if(open!==state)return false;
 if(!syncDropdownOwner(state)||!position(state.list,state.owner)){closeDropdown(false);return false;}
 return true;
}
function followDropdown(state){
 const frame=()=>{
  if(open!==state||!positionDropdown(state))return;
  if(state.rebound){state.rebound=false;renderList(state);focusOption(state,true);}
  state.frame=state.view.requestAnimationFrame(frame);
 };
 state.frame=state.view.requestAnimationFrame(frame);
}
/** Draw a dropdown's button from its input without touching an open menu: a menu open over a replaced form rebinds itself and keeps its cancel value. */
export function drawDropdown(owner){display(owner,adapter(owner));}
/** Re-render a dropdown button after its value changed in code. */
export function refreshDropdown(owner){const a=adapter(owner);if(open&&(open.owner===owner||liveDropdownOwner(open.owner,open.identity)===owner)){open.owner=owner;open.a=a;open.original=open.draft=a.value();open.changed=false;owner.querySelector('.dropdown-btn').setAttribute('aria-expanded','true');renderList(open);focusOption(open);}display(owner,a);}
export function closeDropdown(commit=true){if(!open)return;const state=open,anchored=syncDropdownOwner(state);if(!anchored)commit=false;open=null;state.view.cancelAnimationFrame(state.frame);state.owner.querySelector('.dropdown-btn')?.setAttribute('aria-expanded','false');state.list.remove();if(state.a.multiple&&state.changed){if(state.a.live){if(!commit&&anchored)state.a.set(state.original);}else if(commit)state.a.set(state.a.value());else state.a.restore(state.original);display(state.owner,state.a);}}
function choose(state,button){if(!syncDropdownOwner(state)){closeDropdown(false);return;}const option=state.a.options()[Number(button.dataset.i)];if(!option||option.disabled)return;if(state.a.multiple){const values=selectedValues(state.a);values.has(option.value)?values.delete(option.value):values.add(option.value);state.a.restore(JSON.stringify(state.a.options().filter(o=>values.has(o.value)).map(o=>o.value)));state.changed=state.a.value()!==state.original;if(state.a.live){state.draft=state.a.value();state.a.set(state.draft);if(!syncDropdownOwner(state)){closeDropdown(false);return;}}display(state.owner,state.a);renderList(state);const enabled=[...state.list.querySelectorAll('[role="option"]:not(:disabled)')];state.index=Math.max(0,enabled.findIndex(b=>b.dataset.i===button.dataset.i));focusOption(state);return;}const previous=state.a.value();closeDropdown();if(previous!==option.value)state.a.set(option.value);display(state.owner,state.a);state.owner.querySelector('.dropdown-btn').focus();}
export function openDropdown(owner){const identity=dropdownIdentity(owner);closeDropdown();owner=liveDropdownOwner(owner,identity);if(!owner)return;const a=adapter(owner);if(a.disabled())return;const list=document.createElement('div');list.className=`menu dropdown-list${a.multiple?' multi':''}`;list.role='listbox';if(a.multiple)list.setAttribute('aria-multiselectable','true');floatingHost(owner).append(list);const options=a.options().filter(o=>!o.disabled),selected=selectedValues(a);const state={owner,a,list,identity,view:owner.ownerDocument.defaultView,frame:0,rebound:false,index:Math.max(0,options.findIndex(o=>selected.has(o.value))),original:a.value(),draft:a.value(),changed:false};open=state;owner.querySelector('.dropdown-btn').setAttribute('aria-expanded','true');renderList(state);list.addEventListener('click',e=>{const button=e.target.closest('[data-i]');if(button)choose(state,button);});if(open===state){focusOption(state);followDropdown(state);}}
function labelOf(select){return select.getAttribute('aria-label')||select.closest('label')?.childNodes[0]?.textContent?.trim()||select.name||select.id||'Options';}
/** Enhance a native select; reusable flags: data-xrb-compact (28px), data-xrb-fit-options (stable intrinsic width), data-xrb-align="end" (right-edge popup). */
export function enhanceSelect(select){if(!(select instanceof HTMLSelectElement)||inReactRoot(select)||select.hidden||select.getAttribute('aria-hidden')==='true'||select.multiple||Number(select.size)>1||select.dataset.xrbSelect!==undefined)return()=>{};const owner=document.createElement('span');owner.className='dropdown xrb-select';owner.classList.toggle('xrb-select-fit-options',select.hasAttribute('data-xrb-fit-options'));owner.classList.toggle('xrb-select-compact',select.hasAttribute('data-xrb-compact'));owner.classList.toggle('xrb-select-align-end',select.dataset.xrbAlign==='end');const button=document.createElement('button');button.type='button';button.className='dropdown-btn';button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');button.setAttribute('aria-label',labelOf(select));const originalTabIndex=select.getAttribute('tabindex');select.before(owner);owner.append(select,button);select.dataset.xrbSelect='';select.classList.add('xrb-native-select');select.tabIndex=-1;const a=adapter(owner),sync=()=>display(owner,a);sync();const observer=new MutationObserver(()=>{sync();if(open?.owner===owner)renderList(open);});observer.observe(select,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','selected','label','aria-invalid']});const change=()=>sync();select.addEventListener('change',change);const dispose=()=>{observer.disconnect();select.removeEventListener('change',change);if(open?.owner===owner)closeDropdown();select.classList.remove('xrb-native-select');delete select.dataset.xrbSelect;if(originalTabIndex===null)select.removeAttribute('tabindex');else select.setAttribute('tabindex',originalTabIndex);owner.replaceWith(select);};controllers.set(select,{dispose,sync});return dispose;}
export function enhanceSelects(root=document){const disposers=[...root.querySelectorAll('select')].map(enhanceSelect);const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node instanceof Element){if(node.matches('select'))disposers.push(enhanceSelect(node));node.querySelectorAll?.('select').forEach(select=>disposers.push(enhanceSelect(select)));}});observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true});let alive=true;const refresh=()=>{if(!alive)return;root.querySelectorAll('select[data-xrb-select]').forEach(select=>controllers.get(select)?.sync());requestAnimationFrame(refresh);};requestAnimationFrame(refresh);return()=>{alive=false;observer.disconnect();disposers.splice(0).reverse().forEach(dispose=>dispose());};}
export function installDropdowns(root=document){
 const click=e=>{if(!e.target.isConnected)return;/* an option the list just redrew (multi-select toggle) is still inside it */const button=e.target.closest?.('.dropdown-btn');if(button){e.preventDefault();const owner=button.closest('.dropdown');open?.owner===owner?closeDropdown():openDropdown(owner);}else if(!e.target.closest?.('.dropdown-list'))closeDropdown();};
 const pointer=e=>{const scrollbar=e.target.closest?.('.xrb-scrollbar');const scrollingList=scrollbar&&open?.list.id===scrollbar.getAttribute('aria-controls');if(open?.a.multiple&&!open.owner.contains(e.target)&&!e.target.closest?.('.dropdown-list')&&!scrollingList)closeDropdown();};
 const key=e=>{const button=e.target.closest?.('.dropdown-btn');if(button&&!button.hasAttribute('data-away-disabled')&&!open&&['ArrowDown','ArrowUp','Enter',' '].includes(e.key)){e.preventDefault();openDropdown(button.closest('.dropdown'));return;}if(!open)return;const enabled=[...open.list.querySelectorAll('[role="option"]:not(:disabled)')];if(e.key==='ArrowDown'){e.preventDefault();open.index=(open.index+1)%enabled.length;focusOption(open);}else if(e.key==='ArrowUp'){e.preventDefault();open.index=(open.index-1+enabled.length)%enabled.length;focusOption(open);}else if(e.key==='Home'){e.preventDefault();open.index=0;focusOption(open);}else if(e.key==='End'){e.preventDefault();open.index=enabled.length-1;focusOption(open);}else if(['Enter',' '].includes(e.key)){e.preventDefault();choose(open,document.activeElement);}else if(['Escape','Tab'].includes(e.key)){if(e.key==='Escape')e.preventDefault();const owner=open.owner,identity=open.identity;closeDropdown(e.key!=='Escape');if(e.key==='Escape')liveDropdownOwner(owner,identity)?.querySelector('.dropdown-btn').focus();}};
 const scroll=e=>{
  if(!open||open.list.contains(e.target))return;
  // Replacing a form can scroll the page before the position update finds its replacement anchor.
  if(!open.owner.isConnected&&liveDropdownOwner(open.owner,open.identity))return;
  closeDropdown();
 },resize=()=>closeDropdown();root.addEventListener('click',click);root.addEventListener('pointerdown',pointer,true);root.addEventListener('keydown',key);addEventListener('scroll',scroll,true);addEventListener('resize',resize);return()=>{closeDropdown();root.removeEventListener('click',click);root.removeEventListener('pointerdown',pointer,true);root.removeEventListener('keydown',key);removeEventListener('scroll',scroll,true);removeEventListener('resize',resize);};
}

/** Shared capitalised lifecycle captions, like the header's Restart, Rebuild and Update; source names are formatted separately. */
export function lifecycleStatusLabel(phase, { startedMs = null, pageFps = null, paused = false } = {}) {
  if (paused && (phase === 'running' || phase === 'starting')) return 'Paused';
  if (phase === 'idle') return startedMs ? 'Stopped' : 'Ready';
  if (phase === 'starting' && pageFps != null) return 'Running';
  return ({ 'not-started': 'Ready', starting: 'Starting', waiting: 'Waiting', running: 'Running', 'no-hands': 'No hands', rejected: 'Dropped', paused: 'Paused', stalled: 'Stalled', stopping: 'Stopping', stopped: 'Stopped', failed: 'Failed', cleanup: 'Cleanup', occupied: 'Busy' })[phase] ?? 'Ready';
}
/** The run status tone from its lowercase lifecycle caption: live, busy, paused, stopping, warn, err or idle. */
export function runStatusTone(label){const text=String(label??'');return /^(running|no hands|waiting)\b/i.test(text)?'live':/^(starting|cleanup)\b/i.test(text)?'busy':/^stopping\b/i.test(text)?'stopping':/^failed\b/i.test(text)?'err':/^paused\b/i.test(text)?'paused':/^(busy|stalled|dropped)\b/i.test(text)?'warn':'idle';}
/** Writes a run control's status caption and tone; a detail such as the app or provider name is only in the hover text. */
export function setRunStatus(element,label,detail=''){const text=String(label??''),title=detail?`${text} · ${detail}`:text;if(element.textContent!==text)element.textContent=text;element.dataset.tone=runStatusTone(text);if(element.title!==title)element.title=title;}
/** The run control's Pause/Resume: always present so the control keeps its width, enabled only while something runs. */
export function setPauseButton(button,{paused=false,enabled=false}={}){if(!button.querySelector('svg'))setRunButtonLabel(button,'Pause');const label=paused?'Resume':'Pause';button.setAttribute('aria-label',label);button.dataset.tooltip=label;button.classList.add('xrb-run-pause');button.disabled=!enabled;button.setAttribute('aria-pressed',String(!!paused));}
/** Start/Stop style buttons: a play or stop icon before the label; textContent stays the label. */
export function setRunButtonLabel(button,label){const icon=/^stop/i.test(label)?'stop':/^pause/i.test(label)?'pause':/^(start|take over|resume)/i.test(label)?'play':'reset';const text=String(label).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));button.innerHTML=`${iconSvg(icon)}<span class="xrb-visually-hidden">${text}</span>`;button.classList.add('xrb-run-button');button.setAttribute('aria-label',String(label));button.dataset.tooltip=String(label);}
export function mountSidebarSplitter(grid,{key='xrb.sidebar.width',min=null}={}){
  if(!grid||grid.querySelector(':scope > .xrb-sidebar-splitter'))return;
  min??=parseFloat(getComputedStyle(grid).getPropertyValue('--xrb-sidebar-min'))||270;
  const splitter=document.createElement('div');splitter.className='xrb-sidebar-splitter';splitter.setAttribute('role','separator');splitter.setAttribute('aria-orientation','vertical');splitter.setAttribute('aria-label','Resize sidebar');splitter.tabIndex=0;
  const sidebar=()=>grid.querySelector(':scope > .xrb-workspace-sidebar');
  const max=()=>Math.max(min,Math.round(grid.clientWidth*.4));
  const apply=(width,save=false)=>{const next=Math.round(Math.min(max(),Math.max(min,width)));grid.style.setProperty('--xrb-sidebar-col',`${next}px`);splitter.setAttribute('aria-valuemin',String(min));splitter.setAttribute('aria-valuemax',String(max()));splitter.setAttribute('aria-valuenow',String(next));if(save)try{localStorage.setItem(key,String(next));}catch{}return next;};
  try{const saved=Number(localStorage.getItem(key));if(Number.isFinite(saved)&&saved>0)apply(saved);}catch{}
  splitter.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;event.preventDefault();splitter.setPointerCapture(event.pointerId);
    const startX=event.clientX,startWidth=sidebar()?.getBoundingClientRect().width??min;document.body.classList.add('xrb-sidebar-resizing');
    const move=e=>apply(startWidth+(e.clientX-startX));
    const end=e=>{splitter.removeEventListener('pointermove',move);splitter.removeEventListener('pointerup',end);splitter.removeEventListener('pointercancel',end);document.body.classList.remove('xrb-sidebar-resizing');apply(startWidth+(e.clientX-startX),true);};
    splitter.addEventListener('pointermove',move);splitter.addEventListener('pointerup',end);splitter.addEventListener('pointercancel',end);
  });
  splitter.addEventListener('keydown',event=>{const step=event.shiftKey?64:16,width=sidebar()?.getBoundingClientRect().width??min;if(event.key==='ArrowLeft'){event.preventDefault();apply(width-step,true);}else if(event.key==='ArrowRight'){event.preventDefault();apply(width+step,true);}});
  splitter.addEventListener('dblclick',()=>{grid.style.removeProperty('--xrb-sidebar-col');try{localStorage.removeItem(key);}catch{}});
  grid.append(splitter);
}
/** The spinner that follows a row of actions while one of them works: the busy button keeps its label (disabled, aria-busy)
 * and this says what is happening to assistive technology. Put it after the row's last button. */
export function busyAfter(label){const text=String(label??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);return `<span class="xrb-busy-after" role="status"><span class="xrb-spinner xrb-spinner-small" aria-hidden="true"></span><span class="xrb-visually-hidden">${text}</span></span>`;}
