import { inReactRoot } from '../../shared/react-root.js';

let tooltipSequence=0;

export function installTooltips(root=document){
 const tooltip=document.createElement('div');
 tooltip.className='ds-tooltip';tooltip.role='tooltip';tooltip.id=`ds-tooltip-${++tooltipSequence}`;
 if(typeof tooltip.showPopover==='function')tooltip.setAttribute('popover','manual');
 let owner=null,timer=null,pointer=null;
 // Frame titles name embedded documents, not hover hints. Keep those accessibility semantics.
 const normalize=element=>{
  if(!(element instanceof Element)||!element.hasAttribute('title')||element.matches('iframe,frame')||inReactRoot(element))return;
  element.setAttribute('data-ds-tooltip-title',element.getAttribute('title'));
  element.removeAttribute('title');
 };
 const scan=node=>{normalize(node);node.querySelectorAll?.('[title]').forEach(normalize);};
 // data-no-tooltip keeps an element's accessible name without a hover hint.
 const targetOf=target=>{const element=target.closest?.('[data-tooltip],[data-ds-tooltip-title],button[aria-label],a[aria-label]');return element&&!element.closest('[data-no-tooltip]')?element:null;};
 const messageOf=element=>element.getAttribute('data-tooltip')??element.getAttribute('data-ds-tooltip-title')??element.getAttribute('aria-label')??'';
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
  const chipTip=tooltip.classList.contains('ds-tooltip-chips');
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
   tooltip.dataset.content=content;tooltip.classList.toggle('ds-tooltip-chips',!!chips);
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
 // A redraw can make the hovered control again under a resting pointer. The new control gets no pointer-over until the
 // browser's next hover update and would then wait out the hover delay, so the tooltip would blink out. The control now
 // under the last pointer position keeps the tooltip when the removed one held that position and both show the same
 // hint. The pointer's target moves to it too: a second redraw can land before the browser's hover update does.
 const handOver=()=>{
  if(!pointer||!owner.contains(pointer.target))return false;
  const hit=document.elementFromPoint(pointer.x,pointer.y),next=hit&&targetOf(hit);
  if(!next||!root.contains(next)||messageOf(next)!==messageOf(owner))return false;
  owner=next;pointer.target=hit;
  if(tooltip.isConnected){describe(next);reveal();}
  return true;
 };
 const show=(element,delay=250)=>{
  if(owner===element)return;
  hide();if(!element)return;
  normalize(element);if(!messageOf(element).trim())return;
  owner=element;timer=setTimeout(reveal,delay);
 };
 const track=event=>{pointer=event.pointerType==='touch'?null:{x:event.clientX,y:event.clientY,target:event.target};};
 const enter=event=>{track(event);if(event.pointerType==='touch')return;scan(event.target);const target=targetOf(event.target);if(target&&root.contains(target))show(target);};
 const leave=event=>{if(owner&&owner.contains(event.target)&&!owner.contains(event.relatedTarget))hide();};
 let keyboard=false;const keyed=event=>{if(event.key==='Tab'||event.key.startsWith('Arrow'))keyboard=true;},pointed=()=>{keyboard=false;};addEventListener('keydown',keyed,true);addEventListener('pointerdown',pointed,true);const focus=event=>{scan(event.target);const target=targetOf(event.target);if(target&&root.contains(target)&&keyboard&&target.matches(':focus-visible'))show(target,0);};
 const key=event=>{if(event.key==='Escape')hide();};
 const press=event=>{if(!owner?.hasAttribute('data-tooltip-click-update')||!owner.contains(event.target))hide();};
 scan(root);
 const observer=new MutationObserver(records=>{
  for(const record of records){if(record.type==='attributes')normalize(record.target);else for(const node of record.addedNodes)scan(node);}
  if(owner&&!owner.isConnected){if(!handOver())hide();}
  else if(owner&&tooltip.isConnected)reveal();
 });
 observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true,attributes:true,attributeFilter:['title','data-tooltip','data-ds-tooltip-title','aria-label','hidden']});
 root.addEventListener('pointerover',enter,true);root.addEventListener('pointermove',track,true);root.addEventListener('pointerout',leave,true);root.addEventListener('focusin',focus);root.addEventListener('focusout',hide);root.addEventListener('pointerdown',press,true);root.addEventListener('keydown',key);root.addEventListener('close',hide,true);addEventListener('scroll',hide,true);addEventListener('resize',hide);
 return()=>{observer.disconnect();hide();root.removeEventListener('pointerover',enter,true);root.removeEventListener('pointermove',track,true);root.removeEventListener('pointerout',leave,true);root.removeEventListener('focusin',focus);removeEventListener('keydown',keyed,true);removeEventListener('pointerdown',pointed,true);root.removeEventListener('focusout',hide);root.removeEventListener('pointerdown',press,true);root.removeEventListener('keydown',key);root.removeEventListener('close',hide,true);removeEventListener('scroll',hide,true);removeEventListener('resize',hide);};
}
