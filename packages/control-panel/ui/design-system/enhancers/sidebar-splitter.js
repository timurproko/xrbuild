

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
