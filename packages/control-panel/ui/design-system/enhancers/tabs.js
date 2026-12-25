import { installTabReorder } from './tab-reorder.js';
import { inReactRoot, enhancesInReact } from '../../shared/react-root.js';
import { transitionPanelHeight, panelHeightTransitions } from './panel-motion.js';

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
