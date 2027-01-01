import { inReactRoot } from '../../shared/react-root.js';
import { floatingHost, ownsFloatingScroll } from './floating.js';

export const controllers=new WeakMap();
const searchViews=new WeakMap();
let nextSearch=0;
const searchWords=value=>value.toLowerCase().split(/[-_.\s]+/).filter(Boolean);

export const optionLabel=(owner,value)=>{const labels=owner.dataset.labels?JSON.parse(owner.dataset.labels):null;return labels?.[value]??(!value?(owner.dataset.default||'Default'):owner.dataset.raw?value:value[0]?.toUpperCase()+value.slice(1));};

export function adapter(owner){
  const select=owner.querySelector('select[data-ds-select]');
  if(select)return{multiple:false,options:()=>[...select.options].map((o,i)=>({value:o.value,label:o.textContent||o.label||o.value,disabled:o.disabled,index:i})),value:()=>select.value,set(value){select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));},disabled:()=>select.disabled,restore(value){select.value=value;}};
  const input=owner.querySelector('input');
  const marks=owner.dataset.marks?JSON.parse(owner.dataset.marks):null,markLabels=owner.dataset.markLabels?JSON.parse(owner.dataset.markLabels):null,details=owner.dataset.details?JSON.parse(owner.dataset.details):null,icons=owner.dataset.icons?JSON.parse(owner.dataset.icons):null,iconFallback=owner.dataset.iconFallback||null;
  return{multiple:!!owner.dataset.multi,live:owner.dataset.live==='1',hasMarks:!!marks,options:()=>owner.dataset.options.split('|').map((value,index)=>({value,label:optionLabel(owner,value),disabled:unavailableOption(owner,value),index,mark:marks?.[value]??null,markLabel:markLabels?.[value]??null,detail:details?.[value]??null,icon:icons?.[value]??null,iconFallback})),value:()=>input.value,set(value,commit=true){input.value=value;if(commit)input.dispatchEvent(new Event('change',{bubbles:true}));},disabled:()=>owner.querySelector('.dropdown-btn').disabled,restore(value){input.value=value;}};
}

/** An option is disabled when listed in `data-disabled` (`|`-separated) or labelled "… (unavailable)": it keeps its state but cannot be toggled or chosen. */
export function unavailableOption(owner,value){return (owner.dataset.disabled?owner.dataset.disabled.split('|').includes(value):false)||/\(unavailable\)$/.test(optionLabel(owner,value)||'');}

/** Option content: an optional semantic status dot (`data-marks` maps values to `ok`, `warn` or `err`), then an optional
 *  picture (`data-icons` maps values to image addresses; `data-icon-fallback` replaces one that fails), before the label. */
export function optionContent(option,reserve=false){const parts=[];if(option.mark||reserve){const dot=document.createElement('span');dot.className=option.mark?`ds-status-dot ${option.mark}`:'ds-status-dot placeholder';dot.setAttribute('aria-hidden','true');parts.push(dot);}if(option.icon){const img=document.createElement('img');img.className='ds-option-icon';img.alt='';img.draggable=false;const fallback=option.iconFallback;if(fallback)img.addEventListener('error',()=>{if(img.getAttribute('src')!==fallback)img.src=fallback;});img.src=option.icon;parts.push(img);}const text=document.createElement('span');text.className='ds-option-label';text.textContent=option.label;parts.push(text);if(option.detail){const detail=document.createElement('span');detail.className='ds-option-detail';detail.textContent=option.detail;parts.push(detail);}return parts;}

export let open=null;

// Option pictures start loading when the dropdown first draws, not when it opens, so the open list shows them at once.
const loadedIcons=new Map();
function loadIcons(options){for(const {icon} of options){if(!icon||loadedIcons.has(icon))continue;const img=new Image();img.decoding='async';img.src=icon;loadedIcons.set(icon,img);if(loadedIcons.size>200)loadedIcons.delete(loadedIcons.keys().next().value);}}

function drawPillState(owner,button,a,options){
 if(!owner.classList.contains('ds-select-pill'))return;
 const values=selectedValues(a);
 button.toggleAttribute('data-has-choice',!a.disabled()&&options.some(o=>o.value!==''&&!o.disabled&&values.has(o.value)));
}

export function display(owner,a){const button=owner.querySelector('.dropdown-btn'),source=owner.querySelector('select,input'),options=a.options();let label,mark=null,detail=null,icon=null,iconFallback=null;if(a.multiple){const selected=new Set(JSON.parse(a.value()||'[]'));const chosen=options.filter(o=>selected.has(o.value));const off=chosen.filter(o=>/\(unavailable\)$/.test(o.label||''));label=owner.dataset.summary||(chosen.length>1?`${chosen.length} selected${off.length?` · ${off.map(o=>o.label).join(', ')}`:''}`:chosen[0]?.label)||'None';}else{const current=options.find(o=>o.value===a.value());label=current?.label||(a.value()&&owner.dataset.labels?JSON.parse(owner.dataset.labels)[a.value()]:'')||owner.dataset.placeholder||'\u00a0';mark=current?.mark??null;detail=current?.detail??null;icon=current?.icon??null;iconFallback=current?.iconFallback??null;loadIcons(options);}if(owner.dataset.busyDetail){label=owner.dataset.busyDetail;mark=detail=icon=iconFallback=null;}const shown=`${mark??''}\0${icon??''}\0${label}\0${detail??''}`;if(button.dataset.dsShown!==shown){button.dataset.dsShown=shown;button.replaceChildren(...optionContent({label,mark,detail,icon,iconFallback}));}if(owner.classList.contains('ds-select-fit-options')){let sizer=button.querySelector('.ds-select-sizer');if(!sizer){sizer=document.createElement('span');sizer.className='ds-select-sizer';sizer.setAttribute('aria-hidden','true');button.append(sizer);}const labels=options.map(o=>o.label).join('\n');if(sizer.textContent!==labels)sizer.textContent=labels;}const disabled=a.disabled();if(button.disabled!==disabled)button.disabled=disabled;if(source?.getAttribute('aria-invalid')==='true')button.setAttribute('aria-invalid','true');else button.removeAttribute('aria-invalid');drawPillState(owner,button,a,options);}

export function position(list,owner,search){
 const r=owner.getBoundingClientRect();if(!owner.isConnected||r.width<=0||r.height<=0)return false;
 const fit=owner.classList.contains('ds-select-fit-options'),end=owner.classList.contains('ds-select-align-end'),width=fit?Math.min(r.width,Math.max(0,innerWidth-16)):r.width;
 list.classList.toggle('ds-dropdown-list-tight',owner.matches('.ds-select-compact,.ds-select-pill'));
 list.style.minWidth=`${width}px`;list.style.maxWidth=`${Math.max(width,innerWidth-16)}px`;
 if(search&&!search.width){search.width=list.offsetWidth;list.style.width=`${search.width}px`;}
 // The list lines up with the trigger's start edge, or with its end edge where the start would cross the card or panel
 // around it or the window (end first for align-end); only a list too wide for either sits clamped in the window.
 const w=list.offsetWidth,area=owner.closest('.ds-card,.card,.ds-workspace-sidebar,dialog')?.getBoundingClientRect(),edges=end?[r.right-w,r.left]:[r.left,r.right-w];
 const fits=(x,lo,hi)=>x>=lo-0.5&&x+w<=hi+0.5,inArea=x=>fits(x,Math.max(8,area?.left??8),Math.min(innerWidth-8,area?.right??innerWidth));
 list.style.left=`${edges.find(inArea)??edges.find(x=>fits(x,8,innerWidth-8))??Math.max(8,Math.min(edges[0],innerWidth-w-8))}px`;
 const below=search?.below??(r.bottom+4+list.offsetHeight<=innerHeight);
 if(search)search.below=below;
 list.style.top=`${below?r.bottom+4:Math.max(8,r.top-4-list.offsetHeight)}px`;
 return true;
}

export function selectedValues(a){return a.multiple?new Set(JSON.parse(a.value()||'[]')):new Set([a.value()]);}

/** Optional `data-groups` maps option values to group titles: a new group starts with a line (after the first) and its title.
 * Optional `data-checked` (`|`-separated) ticks options besides the value, for a picker whose button keeps one label. */
export function renderList(state){
 const selected=selectedValues(state.a),checked=new Set((state.owner.dataset.checked||'').split('|').filter(Boolean));
 for(const value of checked)selected.add(value);
 const groups=state.owner.dataset.groups?JSON.parse(state.owner.dataset.groups):null,search=state.search;
 const words=searchWords(search?.input.value??'');
 const options=state.a.options().filter(o=>!words.length||(o.value!==''&&words.every(word=>searchWords(o.label).join(' ').includes(word))));
 let group;const items=[];
 for(const o of options){
  const title=groups?.[o.value]??null;
  if(groups&&title!==group){if(group!==undefined)items.push(Object.assign(document.createElement('hr'),{role:'separator'}));group=title;if(title){const heading=document.createElement('div');heading.className='ds-option-group';heading.role='presentation';heading.textContent=title;items.push(heading);}}
  const b=document.createElement('button');b.type='button';b.role='option';b.dataset.i=String(o.index);
  if(search){b.id=`${search.results.id}-${o.index}`;b.tabIndex=-1;}
  if(title||o.markLabel)b.setAttribute('aria-label',`${title?`${title}: `:''}${o.label}${o.markLabel?`, ${o.markLabel}`:''}`);
  const main=document.createElement('span');main.className='ds-option-main';main.append(...optionContent(o,state.a.hasMarks));b.append(main);
  b.disabled=o.disabled;b.toggleAttribute('data-already-chosen',!state.a.multiple&&checked.has(o.value)&&o.disabled&&state.owner.dataset.disabledCheckTone!=='muted'&&!/\(unavailable\)$/.test(o.label));b.setAttribute('aria-selected',String(selected.has(o.value)));items.push(b);
 }
 if(search){
  if(!options.length){const empty=document.createElement('p');empty.className='ds-dropdown-empty';empty.textContent=search.empty;items.push(empty);}
  search.status.textContent=options.length?`${options.length} ${options.length===1?'result':'results'}`:search.empty;
 }
 (search?.results??state.list).replaceChildren(...items);state.drawn=listSignature(state.owner);state.values=state.a.options().map(o=>o.value);positionDropdown(state);
}

const listSignature=owner=>`${owner.dataset.options}\0${owner.dataset.labels}\0${owner.dataset.disabled??''}`;

/** Draw an open list again when its options changed while it was open (names a browser showed once the person allowed it), keeping focus on the same option. */
export function redrawOpenDropdown(owner){
 if(open?.owner!==owner||open.drawn===listSignature(owner))return;
 const state=open,enabled=()=>[...state.list.querySelectorAll('[role="option"]:not(:disabled)')];
 const focused=state.values?.[Number(enabled()[state.index]?.dataset.i)];
 renderList(state);
 const index=enabled().findIndex(b=>state.values[Number(b.dataset.i)]===focused);
 if(index>=0)state.index=index;
 focusOption(state,true);
}

export function focusOption(state,preventScroll=false){
 const buttons=[...state.list.querySelectorAll('[role="option"]:not(:disabled)')],search=state.search;
 state.index=Math.max(0,Math.min(state.index,buttons.length-1));
 const option=buttons[state.index];
 if(!search){option?.focus({preventScroll});return;}
 for(const button of buttons)button.toggleAttribute('data-search-active',button===option);
 if(option){search.input.setAttribute('aria-activedescendant',option.id);if(!preventScroll)option.scrollIntoView({block:'nearest'});}
 else search.input.removeAttribute('aria-activedescendant');
}

// Stable logical identity lets an open menu survive a form rerender without committing to a detached input.
export function dropdownIdentity(owner){
 const control=owner.querySelector('input,select'),form=owner.closest('form');
 return{document:owner.ownerDocument,form,formId:form?.id,scope:form?.dataset.dropdownScope,name:control?.name,id:control?.id,ownerId:owner.id};
}

export function liveDropdownOwner(owner,identity){
 if(owner.isConnected&&owner.getBoundingClientRect().width>0)return owner;
 let form=identity.form?.isConnected?identity.form:identity.formId?identity.document.getElementById(identity.formId):null;
 if(form&&form.dataset.dropdownScope!==identity.scope)return null;
 const source=form?[...form.querySelectorAll('input,select')].find(input=>identity.name?input.name===identity.name:identity.id&&input.id===identity.id):null;
 const next=source?.closest('.dropdown')??(!identity.form&&(identity.ownerId?identity.document.getElementById(identity.ownerId):identity.id?identity.document.getElementById(identity.id)?.closest('.dropdown'):null));
 return next?.isConnected&&next.getBoundingClientRect().width>0?next:null;
}

export function syncDropdownOwner(state){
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

export function positionDropdown(state){
 if(open!==state)return false;
 if(!syncDropdownOwner(state)||!position(state.list,state.owner,state.search)){closeDropdown(false);return false;}
 return true;
}

export function followDropdown(state){
 const frame=()=>{
  if(open!==state||!positionDropdown(state))return;
  if(state.rebound){state.rebound=false;renderList(state);focusOption(state,true);}
  state.frame=state.view.requestAnimationFrame(frame);
 };
 state.frame=state.view.requestAnimationFrame(frame);
}

/** Draw a dropdown's button from its input without touching an open menu: a menu open over a replaced form rebinds itself and keeps its cancel value. */
export function drawDropdown(owner,search){if(search!==undefined)searchViews.set(owner,search);display(owner,adapter(owner));}

/** Re-render a dropdown button after its value changed in code. */
export function refreshDropdown(owner){const a=adapter(owner);if(open&&(open.owner===owner||liveDropdownOwner(open.owner,open.identity)===owner)){open.owner=owner;open.a=a;open.original=open.draft=a.value();open.changed=false;owner.querySelector('.dropdown-btn').setAttribute('aria-expanded','true');renderList(open);focusOption(open);}display(owner,a);}

export function closeDropdown(commit=true){if(!open)return;const state=open,anchored=syncDropdownOwner(state);if(!anchored)commit=false;open=null;state.view.cancelAnimationFrame(state.frame);state.owner.querySelector('.dropdown-btn')?.setAttribute('aria-expanded','false');state.search?.dispose();state.list.remove();if(state.a.multiple&&state.changed){if(state.a.live){if(!commit&&anchored)state.a.set(state.original);}else if(commit)state.a.set(state.a.value());else state.a.restore(state.original);display(state.owner,state.a);}}

export function choose(state,button){if(!syncDropdownOwner(state)){const lost=state.a.options()[Number(button.dataset.i)];closeDropdown(false);if(lost&&!lost.disabled)state.identity.document.dispatchEvent(new CustomEvent('dropdown-refused',{detail:{param:state.owner.querySelector('input')?.dataset.runParam,value:lost.value}}));return;}const option=state.a.options()[Number(button.dataset.i)];if(!option||option.disabled)return;if(state.a.multiple){const values=selectedValues(state.a);values.has(option.value)?values.delete(option.value):values.add(option.value);state.a.restore(JSON.stringify(state.a.options().filter(o=>values.has(o.value)).map(o=>o.value)));state.changed=state.a.value()!==state.original;if(state.a.live){state.draft=state.a.value();state.a.set(state.draft);if(!syncDropdownOwner(state)){closeDropdown(false);return;}}display(state.owner,state.a);renderList(state);const enabled=[...state.list.querySelectorAll('[role="option"]:not(:disabled)')];state.index=Math.max(0,enabled.findIndex(b=>b.dataset.i===button.dataset.i));focusOption(state);return;}const previous=state.a.value();closeDropdown();if(previous!==option.value||state.owner.hasAttribute('data-reselect'))state.a.set(option.value);display(state.owner,state.a);state.owner.querySelector('.dropdown-btn').focus();}

function addSearch(state,view){
 const row=document.createElement('div'),results=document.createElement('div'),status=document.createElement('span');
 row.className='ds-dropdown-search';results.className='ds-dropdown-results';results.id=`select-results-${++nextSearch}`;results.role='listbox';
 status.className='ds-visually-hidden';status.role='status';
 state.list.classList.add('ds-dropdown-searchable');state.list.append(row,results,status);
 if(state.a.multiple)results.setAttribute('aria-multiselectable','true');
 const filter=()=>{state.index=0;results.scrollTop=0;renderList(state);focusOption(state,true);};
 const clear=()=>{state.search.input.value='';filter();state.search.input.focus({preventScroll:true});};
 const dispose=view.mount(row,results.id,filter,clear);
 state.search={results,status,input:row.querySelector('input'),empty:view.empty,dispose,clear,width:0,below:undefined};
}

export function openDropdown(owner){
 const identity=dropdownIdentity(owner);closeDropdown();owner=liveDropdownOwner(owner,identity);if(!owner)return;
 const a=adapter(owner);if(a.disabled())return;
 const list=document.createElement('div');list.className=`menu dropdown-list${a.multiple?' multi':''}`;
 const all=a.options(),options=all.filter(o=>!o.disabled),selected=selectedValues(a),search=all.length>7?searchViews.get(owner):null;
 floatingHost(owner).append(list);
 const state={owner,a,list,search:null,identity,view:owner.ownerDocument.defaultView,frame:0,rebound:false,index:Math.max(0,options.findIndex(o=>selected.has(o.value))),original:a.value(),draft:a.value(),changed:false};
 if(search)addSearch(state,search);
 else{list.role='listbox';if(a.multiple)list.setAttribute('aria-multiselectable','true');}
 open=state;owner.querySelector('.dropdown-btn').setAttribute('aria-expanded','true');renderList(state);
 list.addEventListener('click',e=>{const button=e.target.closest('[data-i]');if(button)choose(state,button);});
 if(open===state){state.search?.input.focus({preventScroll:true});focusOption(state);state.scrolls=scrollOffsets(owner);followDropdown(state);}
}

/** Taken after the list focuses its option, so a scroll that focus makes counts as part of opening. */
function scrollOffsets(owner){const offsets=new Map();for(let element=owner.parentElement;element;element=element.parentElement)offsets.set(element,[element.scrollTop,element.scrollLeft]);return offsets;}

export function labelOf(select){return select.getAttribute('aria-label')||select.closest('label')?.childNodes[0]?.textContent?.trim()||select.name||select.id||'Options';}

/** Enhance a native select; reusable flags: data-ds-compact (28px), data-ds-fit-options (stable intrinsic width), data-ds-align="end" (right-edge popup). */
export function enhanceSelect(select){if(!(select instanceof HTMLSelectElement)||inReactRoot(select)||select.hidden||select.getAttribute('aria-hidden')==='true'||select.multiple||Number(select.size)>1||select.dataset.dsSelect!==undefined)return()=>{};const owner=document.createElement('span');owner.className='dropdown ds-select';owner.classList.toggle('ds-select-fit-options',select.hasAttribute('data-ds-fit-options'));owner.classList.toggle('ds-select-compact',select.hasAttribute('data-ds-compact'));owner.classList.toggle('ds-select-align-end',select.dataset.dsAlign==='end');const button=document.createElement('button');button.type='button';button.className='dropdown-btn';button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');button.setAttribute('aria-label',labelOf(select));const originalTabIndex=select.getAttribute('tabindex');select.before(owner);owner.append(select,button);select.dataset.dsSelect='';select.classList.add('ds-native-select');select.tabIndex=-1;const a=adapter(owner),sync=()=>display(owner,a);sync();const observer=new MutationObserver(()=>{sync();if(open?.owner===owner)renderList(open);});observer.observe(select,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','selected','label','aria-invalid']});const change=()=>sync();select.addEventListener('change',change);const dispose=()=>{observer.disconnect();select.removeEventListener('change',change);if(open?.owner===owner)closeDropdown();select.classList.remove('ds-native-select');delete select.dataset.dsSelect;if(originalTabIndex===null)select.removeAttribute('tabindex');else select.setAttribute('tabindex',originalTabIndex);owner.replaceWith(select);};controllers.set(select,{dispose,sync});return dispose;}

export function enhanceSelects(root=document){const disposers=[...root.querySelectorAll('select')].map(enhanceSelect);const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node instanceof Element){if(node.matches('select'))disposers.push(enhanceSelect(node));node.querySelectorAll?.('select').forEach(select=>disposers.push(enhanceSelect(select)));}});observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true});let alive=true;const refresh=()=>{if(!alive)return;root.querySelectorAll('select[data-ds-select]').forEach(select=>controllers.get(select)?.sync());requestAnimationFrame(refresh);};requestAnimationFrame(refresh);return()=>{alive=false;observer.disconnect();disposers.splice(0).reverse().forEach(dispose=>dispose());};}

export function installDropdowns(root=document){
 const click=e=>{if(!e.target.isConnected)return;/* an option the list just redrew (multi-select toggle) is still inside it */const button=e.target.closest?.('.dropdown-btn');if(button){e.preventDefault();const owner=button.closest('.dropdown');open?.owner===owner?closeDropdown():openDropdown(owner);}else if(!e.target.closest?.('.dropdown-list'))closeDropdown();};
 const pointer=e=>{if(open?.a.multiple&&!open.owner.contains(e.target)&&!e.target.closest?.('.dropdown-list')&&!ownsFloatingScroll(open.list,e.target))closeDropdown();};
 const key=e=>{
  const button=e.target.closest?.('.dropdown-btn');
  if(button&&!button.hasAttribute('data-away-disabled')&&!open&&['ArrowDown','ArrowUp','Enter',' '].includes(e.key)){e.preventDefault();openDropdown(button.closest('.dropdown'));return;}
  if(!open)return;
  const search=open.search,enabled=[...open.list.querySelectorAll('[role="option"]:not(:disabled)')];
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();if(!enabled.length)return;
   open.index=(open.index+(e.key==='ArrowDown'?1:-1)+enabled.length)%enabled.length;focusOption(open);
  }else if(!search&&['Home','End'].includes(e.key)){e.preventDefault();open.index=e.key==='Home'?0:enabled.length-1;focusOption(open);}
  else if(e.key==='Enter'||(!search&&e.key===' ')){
   e.preventDefault();const choice=search?enabled[open.index]:document.activeElement;if(choice)choose(open,choice);
  }else if(['Escape','Tab'].includes(e.key)){
   const escape=e.key==='Escape';if(escape){e.preventDefault();if(search?.input.value){search.clear();return;}}
   const owner=open.owner,identity=open.identity;closeDropdown(!escape);
   if(escape||search)liveDropdownOwner(owner,identity)?.querySelector('.dropdown-btn').focus();
  }
 };
 const scroll=e=>{
  if(!open||open.list.contains(e.target))return;
  // Replacing a form can scroll the page before the position update finds its replacement anchor.
  if(!open.owner.isConnected&&liveDropdownOwner(open.owner,open.identity))return;
  // The browser reports a scroll at its next frame. One made before or while the list opened (a pick's focus returning to
  // a partly hidden dropdown, then a quick reopen) arrives after it opened and finds its container where the list found it.
  const scroller=e.target.nodeType===Node.DOCUMENT_NODE?e.target.scrollingElement:e.target,offset=open.scrolls.get(scroller);
  if(offset&&offset[0]===scroller.scrollTop&&offset[1]===scroller.scrollLeft)return;
  closeDropdown();
 },resize=()=>closeDropdown();root.addEventListener('click',click);root.addEventListener('pointerdown',pointer,true);root.addEventListener('keydown',key);addEventListener('scroll',scroll,true);addEventListener('resize',resize);return()=>{closeDropdown();root.removeEventListener('click',click);root.removeEventListener('pointerdown',pointer,true);root.removeEventListener('keydown',key);removeEventListener('scroll',scroll,true);removeEventListener('resize',resize);};
}
