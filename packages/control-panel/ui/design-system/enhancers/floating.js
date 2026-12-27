import { open } from './dropdown.js';

// A shown floating element (menu, dropdown list, colour popover) paints in the top layer, above the overlay scrollbars
// and every other panel layer; shown again it comes to the front, unless it holds the focus (a move while it is in use).
export function raiseFloating(element){if(typeof element?.showPopover!=='function'||element.hidden)return element;if(!element.hasAttribute('popover'))element.setAttribute('popover','manual');/* The browser's popover box (inset 0, auto margins) would centre it in the space left of its left/top: it is placed by left/top alone. */element.style.right='auto';element.style.bottom='auto';element.style.margin='0';try{const open=element.matches(':popover-open');if(open&&element.contains(element.ownerDocument.activeElement))return element;if(open)element.hidePopover();element.showPopover();element.ownerDocument.dispatchEvent(new Event('ds-layer-open'));}catch{}return element;}

export function positionFloating(element,{x=0,y=0,anchor=null,gap=6,align='start'}={}){
 raiseFloating(element);element.style.left='0';element.style.top='0';
 const edge=8,view=element.ownerDocument.defaultView,{innerWidth:width,innerHeight:height}=view,rect=anchor?.getBoundingClientRect();
 const below=rect?rect.bottom+gap:y,above=rect?rect.top-gap:y;
 let box=element.getBoundingClientRect();
 if(element.matches('.menu[role="menu"]')){
  const natural=element.scrollHeight+box.height-element.clientHeight, down=Math.max(0,height-edge-Math.max(edge,below)), up=Math.max(0,Math.min(height-edge,above)-edge);
  const opensDown=natural<=down||down>=up;
  element.style.maxHeight=`${opensDown?down:up}px`;
  box=element.getBoundingClientRect();y=opensDown?below:above-box.height;
 }else if(rect)y=below+box.height>height-edge?above-box.height:below;
 if(rect)x=align==='end'?rect.right-box.width:rect.left;
 element.style.left=`${Math.max(edge,Math.min(x,width-box.width-edge))}px`;
 element.style.top=`${Math.max(edge,Math.min(y,height-box.height-edge))}px`;return element;
}

export function openFloating(element,options={}){element.hidden=false;positionFloating(element,options);if(options.focus!==false)element.querySelector('[role="menuitem"]:not(:disabled):not([hidden]),button:not(:disabled):not([hidden]):not(.ds-swatch):not(.swatch)')?.focus();return element;}

/** A popup owns its overlay track even though that track is drawn in a separate layer. */
export function ownsFloatingScroll(element,target){
 const id=target?.closest?.('.ds-scrollbar')?.getAttribute('aria-controls');
 const scroller=id&&element?.ownerDocument.getElementById(id);
 return !!scroller&&element.contains(scroller);
}

export function resumeAnimations(root=document){const elements=[];if(root instanceof Element&&root.dataset.dsAnimationElapsed!==undefined)elements.push(root);elements.push(...root.querySelectorAll?.('[data-ds-animation-elapsed]')??[]);for(const element of elements){const elapsed=Math.max(0,Number(element.dataset.dsAnimationElapsed)||0);element.style.animationDelay=`-${elapsed}ms`;delete element.dataset.dsAnimationElapsed;}return elements;}

/** Floating layers inside a fullscreen element must live in it; the browser shows nothing else while fullscreen. */
/** Where a list or popover for `owner` attaches: a modal dialog and a fullscreen element sit in the browser's top layer, above anything attached to the body. */
export function floatingHost(owner){const modal=owner.closest?.('dialog:modal');if(modal)return modal;const full=owner.ownerDocument.fullscreenElement;return full&&full.contains(owner)?full:owner.ownerDocument.body;}
