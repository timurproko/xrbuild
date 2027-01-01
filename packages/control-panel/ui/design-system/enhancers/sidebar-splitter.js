

export function mountSidebarSplitter(grid,{key='xrb.sidebar.width',min=null}={}){
  if(!grid||grid.querySelector(':scope > .ds-sidebar-splitter'))return;
  min??=parseFloat(getComputedStyle(grid).getPropertyValue('--ds-sidebar-min'))||270;
  const splitter=document.createElement('div');splitter.className='ds-sidebar-splitter';splitter.setAttribute('role','separator');splitter.setAttribute('aria-orientation','vertical');splitter.setAttribute('aria-label','Resize sidebar');splitter.tabIndex=0;
  const sidebar=()=>grid.querySelector(':scope > .ds-workspace-sidebar');
  let preferred = null;
  try {
    const saved = Number(localStorage.getItem(key));
    if (Number.isFinite(saved) && saved > 0) preferred = saved;
  } catch {}
  const apply = (width, save = false) => {
    const style = getComputedStyle(grid);
    // The grid's min-width depends on the sidebar, so measuring the grid would count its overflow as available space.
    const available = Math.min(document.documentElement.clientWidth, parseFloat(style.maxWidth) || Infinity);
    const reserved = parseFloat(style.getPropertyValue('--ds-workspace-detail-min')) + parseFloat(style.columnGap) +
      parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const max = Math.max(min, Math.min(Math.round(available * 0.4), Math.floor(available - reserved)));
    const next = Math.round(Math.min(max, Math.max(min, width)));
    grid.style.setProperty('--ds-sidebar-col', `${next}px`);
    splitter.setAttribute('aria-valuemin', String(min));
    splitter.setAttribute('aria-valuemax', String(max));
    splitter.setAttribute('aria-valuenow', String(next));
    if (save) {
      preferred = next;
      try { localStorage.setItem(key, String(next)); } catch {}
    }
  };
  const fitPreference = () => { if (preferred !== null) apply(preferred); };
  fitPreference();
  addEventListener('resize', fitPreference);
  splitter.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;event.preventDefault();splitter.setPointerCapture(event.pointerId);
    const startX=event.clientX,startWidth=sidebar()?.getBoundingClientRect().width??min;document.body.classList.add('ds-sidebar-resizing');
    const move=e=>apply(startWidth+(e.clientX-startX));
    const end=e=>{splitter.removeEventListener('pointermove',move);splitter.removeEventListener('pointerup',end);splitter.removeEventListener('pointercancel',end);document.body.classList.remove('ds-sidebar-resizing');apply(startWidth+(e.clientX-startX),true);};
    splitter.addEventListener('pointermove',move);splitter.addEventListener('pointerup',end);splitter.addEventListener('pointercancel',end);
  });
  splitter.addEventListener('keydown',event=>{const step=event.shiftKey?64:16,width=sidebar()?.getBoundingClientRect().width??min;if(event.key==='ArrowLeft'){event.preventDefault();apply(width-step,true);}else if(event.key==='ArrowRight'){event.preventDefault();apply(width+step,true);}});
  splitter.addEventListener('dblclick',()=>{preferred=null;grid.style.removeProperty('--ds-sidebar-col');try{localStorage.removeItem(key);}catch{}});
  grid.append(splitter);
}
