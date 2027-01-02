// One per-document overlay layer. Native overflow remains the scroll engine; no content wrappers.
const mounted = new WeakMap();
let sequence = 0;
export function installOverlayScrollbars(doc = document) {
  if (mounted.has(doc)) return mounted.get(doc);
  const win = doc.defaultView;
  if (!win?.ResizeObserver || !win.MutationObserver || !win.matchMedia || !doc.body) return () => {};
  const regions = new Map(), layers = new Map(), generatedIds = new Map();
  const menuScroll = '.menu, .ds-dropdown-results, [data-ds-floating-list]';
  const events = new win.AbortController(), {signal} = events;
  const forced = win.matchMedia('(forced-colors: active)');
  let frame = 0, dirty = true, stopped = false, suspended = false;
  const own = node => node?.nodeType === 1 && (node.matches('.ds-scrollbar-layer') || node.closest('.ds-scrollbar-layer'));
  const schedule = (scan = false) => {
    if (stopped || suspended) return;
    dirty ||= scan;
    if (!frame) frame = win.requestAnimationFrame(update);
  };
  const resize = new win.ResizeObserver(() => schedule(true));
  resize.observe(doc.documentElement);resize.observe(doc.body);
  const mutations = new win.MutationObserver(records => {
    if (records.some(record => !own(record.target) && (record.type === 'attributes'
      || [...record.addedNodes, ...record.removedNodes].some(node => !own(node))))) schedule(true);
  });
  mutations.observe(doc.documentElement, {subtree:true, childList:true, attributes:true, attributeFilter:['class','style','hidden','open','data-ds-scrollbar','data-ds-height-animating','data-page-shell-pending']});
  const setStyle = (element, key, value) => {if (element.style[key] !== value) element.style[key] = value;};
  const idFor = element => {
    if (element.id) return element.id;
    const id = `ds-scroll-region-${++sequence}`;element.id = id;generatedIds.set(element, id);return id;
  };
  const layerFor = host => {
    let layer = layers.get(host);
    if (!layer) {
      layer = doc.createElement('div');layer.className = 'ds-scrollbar-layer';
      // A manual popover stays above menus/dialogs without taking part in document layout.
      if (typeof layer.showPopover === 'function') layer.setAttribute('popover','manual');
      host.append(layer);layers.set(host,layer);
      if (typeof layer.showPopover === 'function') {
        try { layer.showPopover(); } catch { layer.removeAttribute('popover'); }
        // Notices (toasts) stay in front of this new top-layer element.
        doc.dispatchEvent(new win.Event('ds-layer-open'));
      }
    }
    return layer;
  };
  function barFor(element, axis) {
    const listeners = new win.AbortController(), signal = listeners.signal;
    const bar = doc.createElement('div'), thumb = doc.createElement('span');
    bar.className = `ds-scrollbar ds-scrollbar-${axis}`;thumb.className = 'ds-scrollbar-thumb';bar.append(thumb);
    bar.tabIndex = 0;bar.role = 'scrollbar';bar.setAttribute('aria-orientation',axis === 'y' ? 'vertical' : 'horizontal');
    bar.setAttribute('aria-controls',idFor(element));bar.setAttribute('aria-valuemin','0');
    const isPage = element === doc.scrollingElement;
    bar.setAttribute('aria-label',`${axis === 'y' ? 'Vertical' : 'Horizontal'} scroll ${isPage ? 'page' : element.getAttribute('aria-label') || 'region'}`);
    const state = {bar,thumb,element,axis,max:0,length:0,size:0,position:0,rtl:false,drag:null,suspend:()=>{},dispose:()=>{state.suspend();listeners.abort();bar.remove();}};
    const scroll = position => {
      if (bar.hidden || !element.isConnected || !visible(element)) return;
      const value = Math.max(0,Math.min(state.max,position));
      state.position = value;
      if (axis === 'y') element.scrollTop = value;
      else element.scrollLeft = state.rtl ? value - state.max : value;
      schedule();
    };
    bar.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !state.max) return;
      event.preventDefault();event.stopPropagation();bar.focus({preventScroll:true});
      const rect = bar.getBoundingClientRect(),at = axis === 'y' ? event.clientY - rect.top : event.clientX - rect.left;
      if (event.target !== thumb) scroll((at - state.size / 2) / Math.max(1,state.length - state.size) * state.max);
      state.drag = {pointer:event.pointerId,at:axis === 'y' ? event.clientY : event.clientX,position:axis === 'y' ? element.scrollTop : state.rtl ? state.max + element.scrollLeft : element.scrollLeft};
      bar.setPointerCapture(event.pointerId);bar.dataset.dragging = '';
    },{signal});
    bar.addEventListener('pointermove',event => {
      if (!state.drag) return;
      const at = axis === 'y' ? event.clientY : event.clientX;
      scroll(state.drag.position + (at - state.drag.at) / Math.max(1,state.length - state.size) * state.max);
    },{signal});
    const stopDrag = () => {state.drag = null;delete bar.dataset.dragging;};
    state.suspend = () => {
      const pointer = state.drag?.pointer;
      stopDrag();bar.hidden = true;
      if (pointer !== undefined && bar.hasPointerCapture(pointer)) bar.releasePointerCapture(pointer);
      if (doc.activeElement === bar) bar.blur();
    };
    bar.addEventListener('pointerup',stopDrag,{signal});bar.addEventListener('pointercancel',stopDrag,{signal});bar.addEventListener('lostpointercapture',stopDrag,{signal});
    bar.addEventListener('click',event=>event.stopPropagation(),{signal});
    bar.addEventListener('wheel',event=>{
      const delta = axis === 'y' ? event.deltaY : event.deltaX || event.deltaY;
      if (!delta) return;
      event.preventDefault();event.stopPropagation();
      scroll(state.position + delta * (event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? state.length : 1));
    },{signal,passive:false});
    bar.addEventListener('keydown',event=>{
      const page = axis === 'y' ? element.clientHeight : element.clientWidth;
      const steps = {ArrowDown:40,ArrowRight:40,ArrowUp:-40,ArrowLeft:-40,PageDown:page * .9,PageUp:-page * .9,Home:-state.max,End:state.max};
      if (!(event.key in steps)) return;
      event.preventDefault();event.stopPropagation();scroll(state.position + steps[event.key]);
    },{signal});
    return state;
  }
  function visible(element) {
    if (!element.isConnected || element.closest('[hidden], [data-ds-scrollbar="none"], [data-ds-height-animating]')) return false;
    if (typeof element.checkVisibility === 'function' && !element.checkVisibility({visibilityProperty:true, opacityProperty:true, contentVisibilityAuto:true})) return false;
    const box = element.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return false;
    for (let parent = element; parent; parent = parent.parentElement) {
      const style = win.getComputedStyle(parent);
      if (style.visibility === 'hidden' || style.visibility === 'collapse' || style.display === 'none' || style.contentVisibility === 'hidden' || Number(style.opacity) === 0) return false;
    }
    return true;
  }
  function scan() {
    const candidates = new Set(doc.body.closest('[data-ds-scrollbar="none"]') ? [] : [doc.scrollingElement]);
    for (const element of doc.body.querySelectorAll('*')) {
      if (own(element) || element.matches('iframe,canvas,svg,option') || element.closest('[data-ds-scrollbar="none"]')) continue;
      const style = win.getComputedStyle(element);
      if (/(auto|scroll|overlay)/.test(`${style.overflowX} ${style.overflowY}`)) candidates.add(element);
    }
    for (const [element, bars] of regions) if (!candidates.has(element) || !element.isConnected) {
      bars.forEach(state=>state.dispose());regions.delete(element);resize.unobserve(element);element.removeAttribute('data-ds-menu-scroll');
      if (generatedIds.has(element)) {if (element.id === generatedIds.get(element)) element.removeAttribute('id');generatedIds.delete(element);}
    }
    for (const element of candidates) if (element && !regions.has(element)) {regions.set(element,[]);resize.observe(element);}
  }
  const SIDE_PANELS = '.ds-workspace-sidebar, .debug-panel, .hands-panel';
  // The workspace takes over the page's scrolling while the console drawer is open (console-layout.css).
  const MAIN_SCROLL = 'body > .ds-workspace-layout, body > #hands-app > .ds-workspace-layout';
  function viewport(element, isPage, inset) {
    const popup = isPage ? null : element.closest(':popover-open, dialog:modal, .dropdown-list');
    // Top-layer content and portaled dropdowns are above page chrome; ordinary scrollers still stop at it.
    const onPage = isPage || (!popup && !element.closest('.ds-status-bar, .ds-console'));
    const chrome = onPage ? [...doc.querySelectorAll('.ds-status-bar, .ds-console:not([hidden])')].map(e=>e.getBoundingClientRect().top).filter(top=>top>0) : [];
    const box = isPage ? {left:0,top:0,right:win.innerWidth,bottom:win.innerHeight} : element.getBoundingClientRect();
    const result = {left:box.left,top:box.top,right:box.right,bottom:box.bottom};
    let endGap = 0;
    if (!isPage) {
      result.left += element.clientLeft;result.top += element.clientTop;
      result.right = result.left + element.clientWidth;result.bottom = result.top + element.clientHeight;
      // A console tab's bar keeps the tab's own top and bottom padding as its inset, like the page's bar.
      if (element.matches('.ds-console [role="tabpanel"]')) {
        const style = win.getComputedStyle(element);
        result.top += parseFloat(style.paddingTop) || 0;result.bottom -= parseFloat(style.paddingBottom) || 0;
      }
      // A floating dialog's header band stays in view while its body scrolls under it, so its bar runs below the band.
      const band = element.matches('dialog.ds-dialog-floating > .ds-dialog-frame')
        ? element.querySelector(':scope > .ds-dialog-header')
        : element.matches('dialog.ds-dialog-floating') && element.querySelector(':scope > .ds-dialog-frame > .ds-dialog-header');
      if (band) result.top = Math.max(result.top, band.getBoundingClientRect().bottom);
      // Anything scrolled under the sticky header draws its bar behind the header, not over it.
      const header = doc.querySelector('.ds-app-bar, .top');
      if (!popup && header && !header.contains(element) && win.getComputedStyle(header).position !== 'static') chrome.push(-header.getBoundingClientRect().bottom);
      // A sidebar or side panel's scroller keeps its bar inside its content area; it never runs beside the panel's
      // tab header.
      const panel = !popup && element.closest(SIDE_PANELS);
      // Its content area runs from the panel's tab header (or the card's top edge when it has none) to the card's
      // bottom edge; the bar keeps 16px from that area's top and bottom, as the console's does below its tab line.
      let area = null;
      if (panel && panel !== element) {
        const card = panel.getBoundingClientRect(),own = element.getBoundingClientRect();
        // Lists already start below all fixed rows, including search and filters. Align the painted track
        // to that scrollport (update adds the overlay inset), rather than guessing which row is the title.
        let top = own.top - inset;
        if (!element.matches('.ds-sidebar-list')) {
          const heads = [...panel.querySelectorAll('[role="tablist"], .nav-tabs, .ds-workspace-sidebar-heading')].filter(h=>!element.contains(h)&&h.getBoundingClientRect().bottom<=own.top+1);
          top = (heads.length ? Math.max(...heads.map(h=>h.getBoundingClientRect().bottom)) : card.top + panel.clientTop) + 16;
        }
        const bottom = card.bottom - panel.clientTop - 16;
        area = {top,
          bottom: element.nextElementSibling?.matches('.ds-sidebar-list-footer') ? Math.min(bottom, own.bottom) : bottom};
      }
      // Floating content is not clipped by ancestors outside its popup.
      for (let parent = element === popup ? null : element.parentElement; parent && parent !== doc.body; parent = parent.parentElement) {
        const style = win.getComputedStyle(parent),clip = parent.getBoundingClientRect();
        if (style.overflowX !== 'visible') {result.left = Math.max(result.left,clip.left);result.right = Math.min(result.right,clip.right);}
        if (style.overflowY !== 'visible') {result.top = Math.max(result.top,clip.top);result.bottom = Math.min(result.bottom,clip.bottom);}
        if (parent === popup) break;
      }
      if (area) {result.top = area.top;result.bottom = area.bottom;}
    }
    // The main scroll area's bar (the page's, or the workspace's while the console drawer is open) starts where the
    // content starts: below the sticky header and the page's top padding, level with the top of the side panels' cards.
    if (isPage || element.matches(MAIN_SCROLL)) {
      const header = doc.querySelector('.ds-app-bar, .top');
      if (header && win.getComputedStyle(header).position !== 'static') {
        const start = parseFloat(win.getComputedStyle(doc.documentElement).getPropertyValue('--ds-workspace-block-start')) || 0;
        result.top = Math.max(result.top, header.getBoundingClientRect().bottom + start);
        // ...and ends as far above the bottom chrome (the status bar or the drawer) as it starts below the header.
        endGap = parseFloat(win.getComputedStyle(doc.documentElement).getPropertyValue('--ds-workspace-block-end')) || 0;
      }
    }
    result.left = Math.max(0,result.left);result.top = Math.max(0,result.top);
    const tops = chrome.filter(v=>v<0).map(v=>-v),bottoms = chrome.filter(v=>v>0);
    result.top = Math.max(result.top,...tops);
    result.right = Math.min(win.innerWidth,result.right);result.bottom = Math.min(win.innerHeight,result.bottom,...bottoms) - endGap;
    return result;
  }
  function update() {
    frame = 0;if (stopped || suspended) return;
    doc.documentElement.classList.toggle('ds-overlay-scrollbars',!forced.matches);
    if (dirty) {dirty = false;scan();}
    const modal = [...doc.querySelectorAll('dialog:modal')].at(-1);
    const tokens = win.getComputedStyle(doc.documentElement);
    const thickness = parseFloat(tokens.getPropertyValue('--ds-scrollbar-size')) || 10;
    const inset = parseFloat(tokens.getPropertyValue('--ds-scrollbar-inset')) || 2;
    const minimum = parseFloat(tokens.getPropertyValue('--ds-scrollbar-min')) || 24;
    for (const [element,bars] of regions) {
      const isPage = element === doc.scrollingElement,style = win.getComputedStyle(element),box = viewport(element,isPage,inset);
      // A page still drawing keeps its layout out of sight behind Loading (page-loading.js): its bar would scroll nothing a
      // person can see, so it waits for the page.
      const hidden = forced.matches || !visible(element) || (isPage && doc.body.closest('[data-ds-scrollbar="none"], [data-page-shell-pending]')) || (modal && !modal.contains(element)) || (doc.fullscreenElement && !doc.fullscreenElement.contains(element)) || box.right <= box.left || box.bottom <= box.top;
      const axes = {y:!hidden && (isPage || /auto|scroll|overlay/.test(style.overflowY)) && !/hidden|clip/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1,
        x:!hidden && (isPage || /auto|scroll|overlay/.test(style.overflowX)) && !/hidden|clip/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1};
      if (element.matches(menuScroll)) element.toggleAttribute('data-ds-menu-scroll', axes.y);
      for (const axis of ['y','x']) {
        let state = bars.find(item=>item.axis === axis);
        if (!axes[axis]) {if (state) {state.dispose();bars.splice(bars.indexOf(state),1);}continue;}
        if (!state) {state = barFor(element,axis);bars.push(state);}
        const host = element.closest('dialog[open]') ?? doc.body,layer = layerFor(host);
        if (state.bar.parentElement !== layer) layer.append(state.bar);
        const vertical = axis === 'y',view = vertical ? element.clientHeight : element.clientWidth,total = vertical ? element.scrollHeight : element.scrollWidth;
        state.max = Math.max(0,total - view);state.rtl = !vertical && style.direction === 'rtl';
        state.position = vertical ? element.scrollTop : state.rtl ? state.max + element.scrollLeft : element.scrollLeft;
        state.length = Math.max(0,(vertical ? box.bottom - box.top : box.right - box.left) - 2 * inset - (axes[vertical ? 'x':'y'] ? thickness : 0));
        state.size = Math.min(state.length,Math.max(minimum,state.length * view / total));
        const offset = Math.max(0,Math.min(1,state.position / (state.max || 1))) * (state.length - state.size);
        state.bar.hidden = state.length <= 0;
        state.bar.setAttribute('aria-valuemax',String(Math.round(state.max)));state.bar.setAttribute('aria-valuenow',String(Math.round(state.position)));
        setStyle(state.bar,'left',`${vertical ? box.right - thickness - inset : box.left + inset}px`);setStyle(state.bar,'top',`${vertical ? box.top + inset : box.bottom - thickness - inset}px`);
        setStyle(state.bar,vertical ? 'height':'width',`${state.length}px`);
        setStyle(state.thumb,vertical ? 'height':'width',`${state.size}px`);
        setStyle(state.thumb,'transform',`translate${vertical ? 'Y':'X'}(${offset}px)`);
      }
    }
    // The page's layer stays while the page shows, so it keeps its place under every surface opened after it.
    for (const [host,layer] of layers) if (host !== doc.body && (!host.isConnected || !layer.querySelector('.ds-scrollbar:not([hidden])'))) {layer.remove();layers.delete(host);}
  }
  doc.addEventListener('scroll',()=>schedule(),{capture:true,passive:true,signal});
  doc.addEventListener('load',()=>schedule(true),{capture:true,signal});
  win.addEventListener('resize',()=>schedule(true),{passive:true,signal});
  doc.addEventListener('fullscreenchange',()=>schedule(true),{signal});
  forced.addEventListener('change',()=>schedule(true),{signal});
  win.addEventListener('pagehide',()=>{
    suspended = true;win.cancelAnimationFrame(frame);frame = 0;
    for (const bars of regions.values()) bars.forEach(state=>state.suspend());
    // The page's layer stays, so a dialog still open when the page shows again stays above it.
    for (const [host,layer] of layers) if (host !== doc.body) {layer.remove();layers.delete(host);}
  },{signal});
  win.addEventListener('pageshow',()=>{
    suspended = false;
    const page = layers.get(doc.body);
    if (page?.hasAttribute('popover') && !page.matches(':popover-open')) {page.remove();layers.delete(doc.body);}
    layerFor(doc.body);schedule(true);
  },{signal});
  doc.fonts?.ready.then(()=>schedule(true));
  const dispose = () => {
    stopped = true;win.cancelAnimationFrame(frame);events.abort();resize.disconnect();mutations.disconnect();
    for (const [element,bars] of regions) { bars.forEach(state=>state.dispose()); element.removeAttribute('data-ds-menu-scroll'); }
    for (const layer of layers.values()) layer.remove();
    for (const [element,id] of generatedIds) if (element.id === id) element.removeAttribute('id');
    doc.documentElement.classList.remove('ds-overlay-scrollbars');mounted.delete(doc);
  };
  // The page's bars open the top layer first, before any floating dialog, menu or notice, so every one of those paints
  // above them; the top layer stacks in the order its parts open.
  layerFor(doc.body);
  mounted.set(doc,dispose);schedule(true);return dispose;
}

// Importing the shared browser primitives opts the document in once; Node-only consumers stay inert.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const start = () => installOverlayScrollbars(document);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
}
