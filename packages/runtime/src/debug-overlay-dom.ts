import { overlayEyes, overlayColumns, overlayScale, type DebugOverlayConfig, type OverlayBox, type OverlayMount, type DebugOverlayOptions, type DebugOverlayLiveControls, type DebugOverlayPointer } from './debug-overlay.ts';

const MIRRORED_STATES=['hover','active','focus-visible','focus-within','focus'] as const;
const STATE_SELECTOR=/:(hover|active|focus-visible|focus-within|focus)(?![\w-])/g;
// Showing, hiding and switching presets fade rather than cut, short enough that a switch still feels immediate. Opacity
// only: a moving or scaling card would report a shifting place to whatever measures it (the cursor above the overlay).
const ENTER_MS=180,LEAVE_MS=120,STAGGER_MS=30,STAGGERED=5;
const EASE_OUT='cubic-bezier(.2,0,0,1)',EASE_IN='cubic-bezier(.3,0,1,1)';
// The overlay's text colors. Below READABLE opacity the cards' background no longer sets grey labels apart from the scene,
// so text and label colors move toward white as opacity falls, reaching white at 0. Tone colors (good, warn, bad) keep theirs.
const FG='#e3e8ef',MUTED='#97a2b3',READABLE=.5;
// The Camera widget's own text colors and the cards' dim for a part with nothing to show, as the card library draws them.
const IMAGE_FG='#d0d0d0',IMAGE_MUTED='#999999',UNAVAILABLE_DIM=.45;
const towardWhite=(hex:string,amount:number)=>`rgb(${[1,3,5].map(at=>{const channel=parseInt(hex.slice(at,at+2),16);return Math.round(channel+(255-channel)*amount);}).join(',')})`;

function alignRows(sheet:HTMLElement,columns:number,pitch:number,align:string):void {
  const fraction=align==='left'?0:align==='right'?1:.5;
  let row:HTMLElement[]=[],used=0;
  const place=()=>{
    const offset=(columns-used)*pitch*fraction;
    for(const card of row)card.style.translate=offset?`${offset}px`:'';
    row=[];used=0;
  };
  // Match the grid's row-major wrapping; translate the occupied part of a row without changing its tracks or height.
  for(const card of Array.from(sheet.children as HTMLCollectionOf<HTMLElement>)){
    const span=columns>1&&card.dataset.width==='fill'?2:1;
    if(used+span>columns)place();
    // Clamp before the card library measures tracks, or a stale two-block span can create an implicit second track.
    card.style.gridColumn=`span ${span}`;
    row.push(card);used+=span;
  }
  place();
}

export async function mountOverlay(config: DebugOverlayConfig, channelUrl: string, stereo: boolean, onOptions?: (options: DebugOverlayOptions) => void, live?: DebugOverlayLiveControls | null, pointer?: DebugOverlayPointer | null): Promise<OverlayMount> {
  const moduleUrl = new URL(config.module, location.href).href;
  const [library, clients, charts, ui] = await Promise.all([
    import(/* @vite-ignore */ moduleUrl), import(/* @vite-ignore */ new URL('client.mjs', moduleUrl).href), import(/* @vite-ignore */ new URL(config.charts, location.href).href), import(/* @vite-ignore */ new URL('dom-controls.mjs',moduleUrl).href),
  ]);
  const cards=library.createCards(charts),client=clients.createDebugClient();
  const currentOf=(preset:DebugOverlayConfig['preset'])=>({id:preset.id??'current',name:preset.name??'Current'});
  /** What the toolbar's Preset list offers: the run's presets, and the one shown even when it is not among them. */
  const choicesFor=(listed:{id:string;name:string}[]|null)=>{const current=currentOf(config.preset),choices=listed?[...listed]:[current];if(!choices.some(choice=>choice.id===current.id))choices.push(current);return choices;};
  let presetChoices=choicesFor(live?await live.list().catch(()=>null):null);
  const host=document.createElement('div');host.className='app-debug-overlay-host';host.style.cssText='position:fixed;inset:0;z-index:2147483646;pointer-events:none;';
  const shadow=host.attachShadow({mode:'open'}),root=document.createElement('div');root.className='app-debug-overlay';root.style.cssText='position:absolute;inset:0;pointer-events:none;';
  const style=document.createElement('style');style.textContent=`
:host{all:initial}
.app-debug-overlay{--fg:${FG};--muted:${MUTED};--surface:#161c25;--surface-2:#1d2531;--line:#2b3441;--accent:#8aa5ff;--accent-soft:#1b2948;--ok:#74d6a0;--warn:#ffd16b;--err:#ff8b87;--field-hover-line:#667384;--font-sans:system-ui,sans-serif;--font-mono:ui-monospace,Consolas,monospace;--control-font-size:14px;font:16px var(--font-sans);color:var(--fg);color-scheme:dark}
.app-debug-overlay *{pointer-events:none!important;user-select:none;box-sizing:border-box}
.app-debug-overlay [hidden]{display:none!important}
.app-debug-overlay .app-debug-card{background:var(--overlay-surface);border-color:var(--overlay-border);color:var(--fg)}
.app-debug-overlay .app-debug-image{background:var(--overlay-image)}
.app-debug-overlay :is(.app-debug-image-label,.app-debug-image-caption){color:var(--image-fg)}
.app-debug-overlay .app-debug-image-empty{color:var(--image-muted)}
.app-debug-overlay-controls,.app-debug-overlay-controls *{pointer-events:auto!important;user-select:auto}
.app-debug-overlay-controls[data-mirror],.app-debug-overlay-controls[data-mirror] *{pointer-events:none!important}
.app-debug-overlay-controls{position:absolute;top:8px;left:50%;transform-origin:0 0;z-index:2;display:flex;align-items:center;gap:16px;width:max-content;box-sizing:border-box;padding:10px 12px;border:1px solid var(--overlay-border);border-radius:8px;background:var(--overlay-surface);color:var(--fg);font:13px var(--font-sans);flex-wrap:wrap}
.app-debug-overlay-controls label{display:flex;align-items:center;gap:8px;white-space:nowrap;color:var(--muted)}
.app-debug-overlay-controls .app-control-field>span{color:var(--muted)}
.app-debug-overlay-controls input[type=range]{width:120px}
.app-debug-overlay-controls .app-number-control{width:86px}
.app-debug-overlay-controls :focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.app-debug-overlay-controls[data-edge=bottom] .app-select-options{top:auto;bottom:calc(100% + 4px)}
`;
  shadow.append(style,root);document.body.append(host);ui.installControlStyles(shadow);
  let options:DebugOverlayOptions={...(config.preset.overlay??{position:'top',opacity:.7,size:'medium'})};
  let mounts:{dispose():void}[]=[],regions:HTMLElement[]=[],sheets:HTMLElement[]=[],mirror:{redraw():void;dispose():void}|null=null;
  type Picker={element:HTMLElement;button:HTMLButtonElement;dispose():void;setValue(value:string):void;setChoices?(choices:{id:string;name:string}[]):void;setPlacement?(value:DebugOverlayOptions):void};
  let controls:{bar:HTMLElement;position:Picker;size:Picker;preset:Picker;range:HTMLInputElement;percent:HTMLInputElement;stopRange():void;stopNumber():void}[]=[];
  const sync=()=>{
    root.style.setProperty('--overlay-surface',`rgba(22,28,37,${options.opacity})`);
    root.style.setProperty('--overlay-border',`rgba(43,52,65,${options.opacity})`);
    root.style.setProperty('--overlay-image',`rgba(10,10,10,${options.opacity})`);
    const whiten=Math.max(0,Math.min(1,1-options.opacity/READABLE));
    root.style.setProperty('--fg',towardWhite(FG,whiten));root.style.setProperty('--muted',towardWhite(MUTED,whiten));
    root.style.setProperty('--image-fg',towardWhite(IMAGE_FG,whiten));root.style.setProperty('--image-muted',towardWhite(IMAGE_MUTED,whiten));
    // A widget part with nothing to show is dimmed; dimmed white text over the scene reads as grey, so the dim lifts as text whitens.
    root.style.setProperty('--app-debug-dim',String(UNAVAILABLE_DIM+(1-UNAVAILABLE_DIM)*whiten));
    for(const item of controls){item.position.setPlacement?.(options);item.size.setValue(options.size);const opacity=String(options.opacity),percent=String(Math.round(options.opacity*100));if(item.range.value!==opacity)item.range.value=opacity;if(item.percent.value!==percent)item.percent.value=percent;}
    mirror?.redraw(); // Setting an input's value is neither a DOM mutation nor an event.
  };
  const layout=()=>{
    const scale=overlayScale(options.size,root.clientHeight),{position,align}=ui.placement(options),edge=options.toolbar==='bottom'?'bottom':'top';
    // A bottom toolbar grows upward from 8px above the eye's bottom edge, and its lists open upward (data-edge).
    for(const item of controls){if(item.bar.dataset.edge!==edge){item.bar.dataset.edge=edge;item.bar.style.top=edge==='bottom'?'auto':'';item.bar.style.bottom=edge==='bottom'?'8px':'';item.bar.style.transformOrigin=edge==='bottom'?'0 100%':'';}item.bar.style.transform=`scale(${scale}) translateX(-50%)`;item.bar.style.maxWidth=`${Math.max(1,(item.bar.parentElement!.clientWidth-16)/scale)}px`;}
    const barHeight=Math.max(0,...controls.map(item=>item.bar.getBoundingClientRect().height));
    for(const sheet of sheets){
      const eye=sheet.parentElement!,maxColumns=overlayColumns(eye.clientWidth,scale),slots=config.preset.cards.reduce((sum,card)=>sum+(typeof card==='object'&&card.width==='fill'?2:1),0),columns=Math.max(1,Math.min(maxColumns,slots));
      const block=(eye.clientWidth/scale-16-(maxColumns-1)*8)/maxColumns,width=16+columns*block+(columns-1)*8;
      const x=align==='left'?'0':align==='right'?'100%':'50%',tx=align==='left'?'0':align==='right'?'-100%':'-50%';
      // Cards on the toolbar's edge sit 8px clear of it; on the other edge they reach the eye's edge.
      const y=position==='top'?(edge==='top'?`${barHeight+16}px`:'0'):position==='bottom'?(edge==='bottom'?`calc(100% - ${barHeight+16}px)`:'100%'):'50%',ty=position==='top'?'0':position==='bottom'?'-100%':'-50%';
      sheet.style.cssText=`position:absolute;display:grid;gap:8px;padding:8px;box-sizing:border-box;left:${x};top:${y};width:${width}px;max-height:${Math.max(1,(eye.clientHeight-barHeight-24)/scale)}px;overflow:hidden;transform-origin:0 0;transform:scale(${scale}) translate(${tx},${ty});grid-template-columns:repeat(${columns},minmax(0,1fr));`;
      alignRows(sheet,columns,block+8,align);
    }
    sync();
  };
  const change=(patch:Partial<DebugOverlayOptions>)=>{options={...options,...patch};if(Object.keys(patch).every(key=>key==='opacity'))sync();else layout();onOptions?.({...options});};
  // A preset swap in progress keeps options set after it began, so the newer shared options are not undone when it ends.
  let optionsSet=0;
  const setOptions=(next:DebugOverlayOptions)=>{optionsSet++;options={...next};layout();};
  const toolbar=(eye:HTMLElement)=>{
    const bar=document.createElement('div');bar.className='app-debug-overlay-controls';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','Debug overlay options');
    const preset=ui.overlaySelect(document,'Preset',presetChoices,(id:string)=>live?.select(id),live?()=>live.list():undefined,{ariaLabel:'Overlay preset'});preset.setValue(config.preset.id??'current');preset.button.disabled=!live;bar.append(preset.element);
    const position=ui.positionPicker(document,options,(value:Partial<DebugOverlayOptions>)=>change(value),{ariaLabel:'Overlay position'});bar.append(position.element);
    const size=ui.overlaySelect(document,'Size',['small','medium','large'].map(id=>({id,name:id[0].toUpperCase()+id.slice(1)})),(id:string)=>change({size:id}),undefined,{ariaLabel:'Overlay size'});bar.append(size.element);
    const background=document.createElement('label'),range=document.createElement('input'),percent=document.createElement('input');background.append('Opacity',range,percent,'%');
    range.type='range';range.min='0';range.max='1';range.step='.01';range.setAttribute('aria-label','Overlay opacity');
    percent.type='number';percent.min='0';percent.max='100';percent.step='1';percent.setAttribute('aria-label','Overlay opacity percent');
    range.addEventListener('input',()=>change({opacity:Number(range.value)}));
    const precise=()=>{if(percent.value!==''&&percent.validity.valid)change({opacity:Number(percent.value)/100});};percent.addEventListener('input',precise);percent.addEventListener('change',precise);
    bar.append(background);eye.append(bar);
    const stopRange=ui.enhanceRangeDrag(range),stopNumber=ui.enhanceNumberControl(percent,{label:'opacity'});
    for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','keydown','wheel'])bar.addEventListener(type,event=>event.stopPropagation());
    controls.push({bar,position,size,preset,range,percent,stopRange,stopNumber});resize.observe(bar);
    return bar;
  };
  // A woven 3D display stretches each eye half across the whole panel, so the mouse (and a hand pointer) reaches what
  // an eye shows at eye-local x at window x*2. There the one working toolbar sits in an invisible layer stretched by
  // that mapping, and each eye shows an inert copy, redrawn whenever the toolbar changes, with its hover and focus.
  const mirrorStyle=document.createElement('style');
  const mirrorToolbar=(source:HTMLElement,eyes:HTMLElement[])=>{
    if(!mirrorStyle.isConnected){
      const rules=Array.from(shadow.styleSheets).flatMap(sheet=>Array.from(sheet.cssRules)).filter(rule=>rule instanceof CSSStyleRule);
      mirrorStyle.textContent=rules.map(rule=>{const selector=rule.selectorText.replace(STATE_SELECTOR,'[data-mirror-$1]');return selector===rule.selectorText?'':`${selector}{${rule.style.cssText}}`;}).join('\n');
      shadow.append(mirrorStyle);
    }
    let queued=false,stopped=false,copies:HTMLElement[]=[];
    const draw=()=>{
      queued=false;if(stopped)return;
      const from=[source,...Array.from(source.querySelectorAll<HTMLElement>('*'))],states=from.map(element=>MIRRORED_STATES.filter(state=>element.matches(`:${state}`)));
      copies=eyes.map((eye,index)=>{
        const copy=source.cloneNode(true) as HTMLElement,to=[copy,...Array.from(copy.querySelectorAll<HTMLElement>('*'))];
        copy.dataset.mirror='';copy.inert=true;copy.setAttribute('aria-hidden','true');
        to.forEach((twin,i)=>{twin.removeAttribute('id');for(const state of states[i])twin.setAttribute(`data-mirror-${state}`,'');});
        if(copies[index])copies[index].replaceWith(copy);else eye.append(copy);
        from.forEach((element,i)=>{if(element.scrollTop||element.scrollLeft){to[i].scrollTop=element.scrollTop;to[i].scrollLeft=element.scrollLeft;}});
        return copy;
      });
    };
    const redraw=()=>{if(!queued){queued=true;queueMicrotask(draw);}};
    const observer=new MutationObserver(redraw);observer.observe(source,{subtree:true,attributes:true,childList:true,characterData:true});
    const events=['input','change','focusin','focusout','pointerover','pointerout','pointerdown','pointerup','scroll'];
    for(const type of events)source.addEventListener(type,redraw,true);
    draw();
    return{redraw,dispose(){stopped=true;observer.disconnect();for(const type of events)source.removeEventListener(type,redraw,true);for(const copy of copies)copy.remove();}};
  };
  const clear=()=>{mirror?.dispose();mirror=null;pointer?.onPointer?.(null);for(const item of controls){resize.unobserve(item.bar);item.stopRange();item.stopNumber();item.position.dispose();item.size.dispose();item.preset.dispose();}for(const mount of mounts)mount.dispose();mounts=[];for(const eye of regions)eye.remove();regions=[];sheets=[];controls=[];};
  const rebuild=(isStereo:boolean)=>{
    clear();const spanning=isStereo&&!!pointer?.spansPanel;
    for(const region of overlayEyes(isStereo)){const eye=document.createElement('div');eye.style.cssText=`position:absolute;top:0;bottom:0;left:${region.left};width:${region.width};overflow:hidden;`;const sheet=document.createElement('div');sheet.className='app-debug-grid';sheet.setAttribute('aria-hidden','true');eye.append(sheet);root.append(eye);regions.push(eye);sheets.push(sheet);if(!spanning)toolbar(eye);mounts.push(cards.mountCards(sheet,config.preset.cards,{client,running:()=>true,cameraSettings:config.preset.camera}));}
    if(spanning){
      const eyes=[...regions],input=document.createElement('div');input.className='app-debug-overlay-input';
      input.style.cssText='position:absolute;top:0;bottom:0;left:0;width:50%;overflow:hidden;opacity:0;transform:scaleX(2);transform-origin:0 0;';
      root.append(input);regions.push(input);
      const bar=toolbar(input),report=(event:Event)=>pointer?.onPointer?.(event as PointerEvent);
      bar.addEventListener('pointerover',report);bar.addEventListener('pointermove',report);bar.addEventListener('pointerleave',()=>pointer?.onPointer?.(null));
      mirror=mirrorToolbar(bar,eyes);
    }
    layout();
  };
  // What each eye shows over the scene: its widget cards, cut off by their sheet, and its toolbar or the toolbar's copy
  // with an open list. Not the invisible working toolbar, which reports the mouse over it itself.
  const covers=(boxes:readonly OverlayBox[])=>sheets.some(sheet=>{
    const eye=sheet.parentElement!,clip=eye.getBoundingClientRect(),cut=sheet.getBoundingClientRect();
    return Array.from(eye.querySelectorAll<HTMLElement>('.app-debug-card,.app-debug-overlay-controls,.app-debug-overlay-controls [role=listbox]')).some(part=>{
      const r=part.getBoundingClientRect(),inSheet=sheet.contains(part);
      const left=Math.max(r.left,clip.left,inSheet?cut.left:-Infinity),right=Math.min(r.right,clip.right,inSheet?cut.right:Infinity);
      const top=Math.max(r.top,clip.top,inSheet?cut.top:-Infinity),bottom=Math.min(r.bottom,clip.bottom,inSheet?cut.bottom:Infinity);
      return left<right&&top<bottom&&boxes.some(box=>box.left<right&&box.left+box.width>left&&box.top<bottom&&box.top+box.height>top);
    });
  });
  // Reduced motion is read at each move, so changing the system setting applies without remounting.
  const moving=()=>typeof root.animate==='function'&&!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const cardsBySheet=()=>sheets.map(sheet=>Array.from(sheet.querySelectorAll<HTMLElement>('.app-debug-card')));
  // Each eye's cards arrive in the same order and at the same moments, so a 3D view never shows the eyes apart.
  const reveal=()=>{if(moving())for(const sheetCards of cardsBySheet())sheetCards.forEach((card,index)=>card.animate([{opacity:0},{opacity:1}],{duration:ENTER_MS,delay:Math.min(index,STAGGERED)*STAGGER_MS,easing:EASE_OUT,fill:'backwards'}));};
  // From whatever opacity a card has now, also halfway through arriving; the cards are replaced or removed right after.
  const conceal=(parts:HTMLElement[])=>moving()?Promise.all(parts.map(part=>part.animate({opacity:0},{duration:LEAVE_MS,easing:EASE_IN,fill:'forwards'}).finished.catch(()=>{}))).then(()=>{}):Promise.resolve();
  let closed=false,leaving=false,swap=0;
  const replace=async(next:DebugOverlayConfig)=>{
    const intent=++swap,set=optionsSet,[listed]=await Promise.all([live?live.list().catch(()=>null):null,conceal(cardsBySheet().flat())]);
    if(closed||leaving||intent!==swap)return;
    config=next;if(set===optionsSet)options={...(next.preset.overlay??options)};presetChoices=choicesFor(listed??presetChoices);
    for(const mount of mounts)mount.dispose();
    mounts=sheets.map(sheet=>cards.mountCards(sheet,config.preset.cards,{client,running:()=>true,cameraSettings:config.preset.camera}));
    for(const item of controls){item.preset.setChoices?.(presetChoices);item.preset.setValue(currentOf(config.preset).id);}
    layout();reveal();
  };
  const leave=()=>{
    leaving=true;host.style.pointerEvents='none';for(const item of controls)item.bar.inert=true;
    return conceal([root]);
  };
  const resize=new ResizeObserver(layout);resize.observe(root);rebuild(stereo);client.connect(channelUrl);
  if(moving())root.animate([{opacity:0},{opacity:1}],{duration:ENTER_MS,easing:EASE_OUT});
  reveal();
  return{rebuild,covers,replace,setOptions,leave,dispose(){closed=true;resize.disconnect();clear();client.close();host.remove();}};
}
