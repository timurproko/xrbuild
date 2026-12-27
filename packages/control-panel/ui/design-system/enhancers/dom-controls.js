// Portable DOM controls shared by the panel design system and hosted overlays. No page or plugin dependencies.
let nextId = 0;
export function controlStyles(prefix = 'app', ranges = true) {
  const p = `.${prefix}`;
  const css = `
${p}-control-field{display:flex;align-items:center;gap:8px;min-width:0}
${p}-select{position:relative;display:inline-grid;grid-template-columns:minmax(0,1fr);min-width:90px}
${p}-select-button,${p}-select-sizer{grid-area:1/1;min-height:36px;padding:7px 34px 7px 10px;border:1px solid transparent;font:500 14px var(--font-sans,system-ui,sans-serif);white-space:nowrap}
${p}-select-button{position:relative;width:100%;border-radius:6px;background:var(--surface-2);color:var(--fg);text-align:left;cursor:pointer}
${p}-select-sizer{display:grid;visibility:hidden;pointer-events:none}
${p}-select-sizer>span{grid-area:1/1;max-width:160px;overflow:hidden}
${p}-select-button>span{display:block;max-width:160px;overflow:hidden;text-overflow:ellipsis}
${p}-select-button::after{content:"";position:absolute;right:14px;top:50%;width:5px;height:5px;border:solid var(--muted);border-width:0 2px 2px 0;transform:translateY(-70%) rotate(45deg)}
${p}-select-button:hover:not(:disabled){border-color:var(--field-hover-line,var(--muted))}
${p}-select-button:hover:not(:disabled)::after{border-color:var(--fg)}
${p}-select-button[aria-expanded=true],${p}-select-button:focus-visible{outline:none;border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
${p}-select-button[aria-expanded=true]::after{border-color:var(--accent);transform:translateY(-30%) rotate(225deg)}
${p}-select-options{position:absolute;top:calc(100% + 4px);left:0;min-width:100%;max-width:260px;max-height:min(260px,calc(100vh - 90px));overflow:auto;padding:4px;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:8px;z-index:10;box-shadow:0 8px 24px #0003}
${p}-select-options[hidden]{display:none}
${p}-select-options hr{height:0;border:0;border-top:1px solid var(--line);margin:6px 0}
${p}-select-options button{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;min-height:32px;border:0;border-radius:4px;background:transparent;color:var(--fg);font:500 14px var(--font-sans,system-ui,sans-serif);text-align:left;padding:6px 10px;cursor:pointer}
${p}-select-options button:hover:not([aria-selected=true]),${p}-select-options button:focus-visible:not([aria-selected=true]){background:var(--accent-soft);color:var(--accent);outline:none}
${p}-select-options button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
${p}-select-check{visibility:hidden;display:block;box-sizing:content-box;flex:none;width:7px;height:4px;border:solid currentColor;border-width:0 0 2px 2px;transform:translateY(-1px) rotate(-45deg);color:var(--accent)}
${p}-select-options [aria-selected=true]{color:var(--accent);background:transparent}
${p}-select-options [aria-selected=true] ${p}-select-check{visibility:visible}
${p}-number-control{position:relative;display:block;width:100%;min-width:0}
${p}-number-control input{box-sizing:border-box;width:100%;min-height:36px;padding:7px 34px 7px 10px;border:1px solid transparent;border-radius:6px;background:var(--surface-2);color:var(--fg);font:400 14px var(--font-sans,system-ui,sans-serif);appearance:textfield;-moz-appearance:textfield}
${p}-number-control input:hover{border-color:var(--field-hover-line,var(--muted))}
${p}-number-control input::-webkit-inner-spin-button,${p}-number-control input::-webkit-outer-spin-button{margin:0;appearance:none;-webkit-appearance:none}
${p}-number-control input:focus-visible{outline:none}
${p}-number-control:has(input:focus-visible)::after{content:"";position:absolute;inset:0;z-index:2;pointer-events:none;border:2px solid var(--accent);border-radius:6px}
${p}-number-steps{position:absolute;top:1px;right:1px;bottom:1px;display:grid;width:30px;overflow:hidden;border-left:1px solid var(--line);border-radius:0 5px 5px 0}
${p}-number-steps button{min-width:0;min-height:0;height:auto;padding:0;border:0!important;border-radius:0;background:transparent;color:var(--muted);box-shadow:none;cursor:pointer}
${p}-number-steps button+button{border-top:1px solid var(--line)!important}
${p}-number-steps button:hover{background:var(--surface-2);color:var(--fg)}
${p}-number-steps button:focus-visible{position:relative;z-index:1;outline:2px solid var(--accent);outline-offset:-2px}
${p}-step-arrow{display:block;box-sizing:content-box;width:5px;height:5px;margin:auto;border:solid currentColor;border-width:0 2px 2px 0}
${p}-step-up{transform:translateY(2px) rotate(225deg)}
${p}-step-down{transform:translateY(-2px) rotate(45deg)}
input${p}-range{min-width:0;width:100%;height:16px;margin:0;padding:0;appearance:none;border:0;background:transparent;touch-action:none}
input${p}-range:focus,input${p}-range:focus-visible{outline:none;box-shadow:none}
input${p}-range::-webkit-slider-runnable-track{box-sizing:border-box;width:100%;height:4px;border:1px solid color-mix(in srgb,var(--muted) 58%,var(--line));border-radius:2px;background:var(--surface)}
input${p}-range::-webkit-slider-thumb{width:16px;height:16px;margin-top:-7px;appearance:none;border:0;border-radius:50%;background:var(--accent);box-shadow:0 0 0 1px var(--accent)}
input${p}-range::-moz-range-track{height:4px;border:1px solid var(--muted);border-radius:2px;background:var(--surface)}
input${p}-range::-moz-range-thumb{width:16px;height:16px;border:0;border-radius:50%;background:var(--accent)}
input${p}-range:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 3px var(--surface),0 0 0 5px var(--accent)}
`;
  return ranges ? css : css.slice(0, css.indexOf(`input${p}-range`));
}
export function installControlStyles(tree, prefix = 'app', ranges = true) {
  const target = tree.head ?? tree, id = `${prefix}-portable-controls-style`;
  if (tree.getElementById?.(id)) return;
  const style = (tree.ownerDocument ?? tree).createElement('style'); style.id = id; style.textContent = controlStyles(prefix, ranges); target.appendChild(style);
}

export function enhanceNumberControl(input, {prefix = 'app', label = 'value', delegated = false} = {}) {
  if (input.type !== 'number' || input.closest(`.${prefix}-number-control`)) return () => {};
  const doc = input.ownerDocument, control = doc.createElement('span'), steps = doc.createElement('span');
  control.className = `${prefix}-number-control`; control.dataset[`${prefix}NumberGenerated`] = ''; steps.className = `${prefix}-number-steps`;
  for (const direction of ['up','down']) {
    const button = doc.createElement('button'), arrow = doc.createElement('span');button.type='button';button.dataset.numberStep=direction;button.setAttribute('aria-label',`${direction==='up'?'Increase':'Decrease'} ${label}`);
    arrow.className=`${prefix}-step-arrow ${prefix}-step-${direction}`;button.append(arrow);steps.append(button);
    if (!delegated) button.addEventListener('click',()=>{if(input.disabled)return;direction==='up'?input.stepUp():input.stepDown();input.dispatchEvent(new doc.defaultView.Event('change',{bubbles:true,composed:true}));});
  }
  input.before(control);control.append(input,steps);
  return ()=>{if(control.isConnected)control.replaceWith(input);};
}

/** Explicit pointer handling also supports untrusted pointer events sent by hand/mouse emulation. */
export function enhanceRangeDrag(input, {prefix = 'app'} = {}) {
  input.classList.add(`${prefix}-range`);const doc=input.ownerDocument,view=doc.defaultView;let active=null;
  const emit=type=>input.dispatchEvent(new view.Event(type,{bubbles:true,composed:true}));
  const update=event=>{const r=input.getBoundingClientRect(),radius=r.height/2,min=Number(input.min||0),max=Number(input.max||100),fraction=Math.max(0,Math.min(1,(event.clientX-r.left-radius)/Math.max(1,r.width-2*radius)));const previous=input.value;input.value=String(min+fraction*(max-min));if(input.value!==previous)emit('input');};
  const move=event=>{if(active&&event.pointerId===active.id){event.preventDefault();update(event);}};
  const end=event=>{if(!active||event.pointerId!==active.id)return;const saved=active;active=null;doc.removeEventListener('pointermove',move,true);doc.removeEventListener('pointerup',end,true);doc.removeEventListener('pointercancel',end,true);try{input.releasePointerCapture(saved.id);}catch{}if(event.type==='pointercancel'){input.value=saved.value;emit('input');}if(input.value!==saved.value)emit('change');};
  const down=event=>{if(input.disabled||event.button!==0)return;event.preventDefault();input.focus();active={id:event.pointerId,value:input.value};try{input.setPointerCapture(event.pointerId);}catch{}doc.addEventListener('pointermove',move,true);doc.addEventListener('pointerup',end,true);doc.addEventListener('pointercancel',end,true);update(event);};
  input.addEventListener('pointerdown',down);
  return()=>{input.removeEventListener('pointerdown',down);doc.removeEventListener('pointermove',move,true);doc.removeEventListener('pointerup',end,true);doc.removeEventListener('pointercancel',end,true);if(active){try{input.releasePointerCapture(active.id);}catch{}active=null;}};
}

/** DOM-only popup: offscreen hosts cannot reliably composite the OS popup of a native select. */
export function overlaySelect(doc, label, initialChoices, onChange, load, {prefix='app',ariaLabel=label,hideLabel=false,display=null,selected=null,portal=false,initialValue=null,fullWidth=false,place=null,sizingLabels=null}={}) {
  let choices=initialChoices;
  const field=doc.createElement('div');field.className=`${prefix}-control-field`;
  if(!hideLabel){const caption=doc.createElement('span');caption.textContent=label;field.append(caption);}
  const control=doc.createElement('span');control.className=`${prefix}-select`;
  const button=doc.createElement('button');button.className=`${prefix}-select-button`;button.type='button';button.setAttribute('aria-label',ariaLabel);button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');
  const value=doc.createElement('span');button.append(value);
  const sizer=doc.createElement('span');sizer.className=`${prefix}-select-sizer`;sizer.setAttribute('aria-hidden','true');
  const sizeToChoices=()=>{if(fullWidth)return;sizer.replaceChildren(...(sizingLabels??choices.map(c=>c.name)).map(label=>{const item=doc.createElement('span');item.textContent=label;return item;}));};
  const list=doc.createElement('div');list.id=`portable-options-${++nextId}`;list.className=`${prefix}-select-options`;list.dataset.dsFloatingList='';list.setAttribute('role','listbox');list.setAttribute('aria-label',label);if(selected)list.setAttribute('aria-multiselectable','true');list.hidden=true;button.setAttribute('aria-controls',list.id);
  control.append(button);if(!fullWidth)control.append(sizer);(portal?doc.body:control).append(list);field.append(control);
  if(fullWidth){field.style.width='100%';control.style.width='100%';}
  let current=initialValue??choices[0]?.id??'',disposed=false,loading=false,rendering=false;
  const close=(focus=false)=>{list.hidden=true;button.setAttribute('aria-expanded','false');if(focus)button.focus();};
  const setValue=id=>{current=id;value.textContent=display?display(id):choices.find(c=>c.id===id)?.name??id;for(const item of list.querySelectorAll('[role=option]'))item.setAttribute('aria-selected',String(selected?selected(item.dataset.value,id):item.dataset.value===id));};
  const focusItem=()=>{(list.querySelector('[aria-selected=true]')??list.querySelector('[role=option]'))?.focus();};
  const choose=id=>{close(true);void Promise.resolve(onChange(id)).catch(()=>{if(!disposed){setValue(current);button.setAttribute('aria-invalid','true');}});};
  const render=()=>{const wasOpen=!list.hidden;rendering=true;sizeToChoices();list.replaceChildren();let group=null;for(const choice of choices){if(group&&choice.group!==group){const divider=doc.createElement('hr');divider.setAttribute('role','separator');list.append(divider);}group=choice.group;const item=doc.createElement('button');item.type='button';item.tabIndex=-1;item.dataset.value=choice.id;item.setAttribute('role','option');if(choice.group)item.setAttribute('aria-label',`${choice.group} ${choice.name}`);const name=doc.createElement('span'),check=doc.createElement('span');name.textContent=choice.name;check.className=`${prefix}-select-check`;check.setAttribute('aria-hidden','true');item.append(name,check);item.addEventListener('click',()=>choose(choice.id));list.append(item);}setValue(current);if(wasOpen)focusItem();rendering=false;};
  const open=async()=>{if(disposed||loading)return;button.removeAttribute('aria-invalid');list.hidden=false;if(portal){const r=button.getBoundingClientRect(),view=doc.defaultView;list.style.cssText=`position:fixed;width:${r.width}px;min-width:0;max-width:${view.innerWidth-16}px;left:0;top:0;visibility:hidden;z-index:1000`;if(place)place(list,button);else{list.style.left=`${Math.max(8,Math.min(r.left,view.innerWidth-list.offsetWidth-8))}px`;list.style.top=`${Math.max(8,Math.min(r.bottom+4,view.innerHeight-list.offsetHeight-8))}px`;}list.style.visibility='';}button.setAttribute('aria-expanded','true');focusItem();if(load){loading=true;button.setAttribute('aria-busy','true');try{const next=await load();if(!disposed&&next.length){choices=next;render();if(!list.hidden)focusItem();}}catch{if(!disposed){button.setAttribute('aria-invalid','true');if(!list.hidden){const error=doc.createElement('div');error.setAttribute('role','status');error.textContent='Could not load presets.';const retry=doc.createElement('button');retry.type='button';retry.textContent='Retry';retry.addEventListener('click',()=>void open());list.append(error,retry);}}}finally{loading=false;button.removeAttribute('aria-busy');}}};
  button.addEventListener('click',()=>{if(list.hidden)void open();else close();});
  button.addEventListener('keydown',event=>{if(['ArrowDown','ArrowUp','Enter',' '].includes(event.key)){event.preventDefault();void open();}});
  const keys=event=>{if(event.key==='Escape'&&!list.hidden){event.preventDefault();event.stopPropagation();close(true);}else if(event.key==='Tab')close();else if(!list.hidden&&list.contains(event.target)){const items=[...list.querySelectorAll('[role=option]')],tree=list.getRootNode(),active=items.indexOf(tree.activeElement??doc.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const index=event.key==='Home'?0:event.key==='End'?items.length-1:(active+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;items[index]?.focus();}else if((event.key==='Enter'||event.key===' ')&&active>=0){event.preventDefault();const id=items[active]?.dataset.value;if(id)choose(id);}}};
  field.addEventListener('keydown',keys);if(portal)list.addEventListener('keydown',keys);
  const track=node=>node?.closest?.('.ds-scrollbar')?.getAttribute('aria-controls')===list.id;
  const focusout=event=>{if(rendering||field.contains(event.relatedTarget)||list.contains(event.relatedTarget)||track(event.relatedTarget))return;queueMicrotask(()=>{if(disposed||rendering)return;const active=list.getRootNode().activeElement??doc.activeElement;if(!field.contains(active)&&!list.contains(active)&&!track(active))close();});};field.addEventListener('focusout',focusout);if(portal)list.addEventListener('focusout',focusout);
  const outside=event=>{const path=event.composedPath();if(!path.includes(field)&&!path.includes(list)&&!track(path[0]))close();};doc.addEventListener('pointerdown',outside,true);render();
  return{element:field,button,setValue,setChoices(next){choices=next;render();},dispose(){disposed=true;doc.removeEventListener('pointerdown',outside,true);list.remove();field.remove();}};
}

export function placement(options) {
  return {position:['top','bottom'].includes(options.position)?options.position:'center',align:options.align??(['left','right'].includes(options.position)?options.position:'center')};
}
export function positionPicker(doc, initial, onChange, options={}) {
  let current=placement(initial);
  const choices=[...['top','center','bottom'].map(id=>({id:`vertical:${id}`,name:id[0].toUpperCase()+id.slice(1),group:'Vertical'})),...['left','center','right'].map(id=>({id:`horizontal:${id}`,name:id[0].toUpperCase()+id.slice(1),group:'Horizontal'}))];
  const picker=overlaySelect(doc,'Position',choices,id=>{const [axis,value]=id.split(':');current={...current,[axis==='vertical'?'position':'align']:value};sync();return onChange({...current});},undefined,{...options,sizingLabels:['top','center','bottom'].flatMap(vertical=>['left','center','right'].map(horizontal=>vertical==='center'&&horizontal==='center'?'Center':`${vertical[0].toUpperCase()+vertical.slice(1)} · ${horizontal[0].toUpperCase()+horizontal.slice(1)}`)),initialValue:`${current.position}/${current.align}`,display:value=>{const [vertical,horizontal]=value.split('/');return vertical==='center'&&horizontal==='center'?'Center':[vertical,horizontal].map(v=>v[0].toUpperCase()+v.slice(1)).join(' · ');},selected:(id,value)=>{const [axis,choice]=id.split(':'),[vertical,horizontal]=value.split('/');return choice===(axis==='vertical'?vertical:horizontal);}});
  const sync=()=>picker.setValue(`${current.position}/${current.align}`);sync();
  return{...picker,setPlacement(value){current=placement(value);sync();}};
}
