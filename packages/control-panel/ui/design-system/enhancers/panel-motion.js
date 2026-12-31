

export const revealAnimations=new WeakMap();

export function setRevealed(element,visible,{elapsed=0}={}){const next=visible?'1':'0';if(element.dataset.dsRevealed===next)return;element.dataset.dsRevealed=next;revealAnimations.get(element)?.cancel();revealAnimations.delete(element);if(matchMedia('(prefers-reduced-motion: reduce)').matches||element.closest('[data-page-pending]')){element.style.removeProperty('overflow');element.hidden=!visible;return;}if(visible)element.hidden=false;else if(element.hidden)return;const height=element.getBoundingClientRect().height,frames=visible?[{height:'0px',opacity:0,transform:'translateY(-6px)'},{height:`${height}px`,opacity:1,transform:'translateY(0)'}]:[{height:`${height}px`,opacity:1,transform:'translateY(0)'},{height:'0px',opacity:0,transform:'translateY(-6px)'}];element.style.overflow='hidden';const animation=element.animate(frames,{duration:180,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'});animation.currentTime=Math.max(0,Math.min(180,Number(elapsed)||0));revealAnimations.set(element,animation);void animation.finished.catch(()=>{}).then(()=>{if(revealAnimations.get(element)!==animation)return;revealAnimations.delete(element);element.style.removeProperty('overflow');animation.cancel();if(element.dataset.dsRevealed==='0')element.hidden=true;});}

export function stabilizePanelHeight(root,{selector=':scope > .card'}={}){[...root.querySelectorAll(selector)].forEach(element=>element.style.removeProperty('min-height'));}

export const panelHeightTransitions=new WeakMap();

/** A motion token's value from the page's design tokens; 0 ms and the browser's own easing where the page has none. */
export const tokenValue=name=>typeof getComputedStyle==='function'&&typeof document!=='undefined'?getComputedStyle(document.documentElement).getPropertyValue(name).trim():'';

export const tokenMs=name=>{const raw=tokenValue(name),number=parseFloat(raw);return Number.isFinite(number)?(raw.endsWith('ms')?number:number*1000):0;};

export function transitionPanelHeight(root,render,{selector=':scope > .card',duration=tokenMs('--ds-duration-medium'),beforeHeight=null,onFinish=()=>{}}={}){
 const elements=()=>selector===':scope'?[root]:[...root.querySelectorAll(selector)];
 const before=elements().map(element=>({className:element.className,height:beforeHeight??element.getBoundingClientRect().height}));
 render();const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;let animated=false;
 elements().forEach((element,index)=>{
  const previous=before[index];panelHeightTransitions.get(element)?.();element.style.removeProperty('min-height');
  const target=element.getBoundingClientRect().height;
  if(reduced||!previous||previous.className!==element.className||Math.abs(previous.height-target)<1)return;
  animated=true;const transition=element.style.transition,height=element.style.height,overflow=element.style.overflow;let frame=null,timer=null;
  const finish=()=>{cancelAnimationFrame(frame);clearTimeout(timer);element.style.removeProperty('height');element.style.removeProperty('overflow');if(height)element.style.height=height;if(overflow)element.style.overflow=overflow;element.style.transition=transition;element.removeAttribute('data-ds-height-animating');panelHeightTransitions.delete(element);onFinish(element);};
  panelHeightTransitions.set(element,finish);element.setAttribute('data-ds-height-animating','');element.style.transition='none';element.style.height=`${previous.height}px`;element.style.overflow='hidden';void element.offsetHeight;
  frame=requestAnimationFrame(()=>{element.style.transition=`height ${duration}ms ${tokenValue('--ds-ease-emphasized')||'ease'}`;element.style.height=`${target}px`;timer=setTimeout(finish,duration);});
 });return animated?duration:0;
}

const dialogSizeAnimations=new WeakMap();
/**
 * Eases an open dialog from the size it has now to the size the next change gives it, so a dialog that turns from a small
 * one into a full one (or back) grows from its centre instead of jumping. Call it before the change and call what it
 * returns once the change is drawn. A closed dialog, or a person who asks for reduced motion, gets no motion.
 */
export function easeDialogSize(dialog,{duration=tokenMs('--ds-duration-medium')}={}){
 if(!dialog.open||matchMedia('(prefers-reduced-motion: reduce)').matches)return()=>0;
 // Measured while an earlier easing still runs, this is where that one is now, so a second change continues from it.
 const from=dialog.getBoundingClientRect();
 return()=>{
  dialogSizeAnimations.get(dialog)?.cancel();
  if(!dialog.open)return 0;
  const to=dialog.getBoundingClientRect();
  if(Math.abs(from.width-to.width)<1&&Math.abs(from.height-to.height)<1)return 0;
  const animation=dialog.animate([{width:`${from.width}px`,height:`${from.height}px`,overflow:'hidden'},{width:`${to.width}px`,height:`${to.height}px`,overflow:'hidden'}],{duration,easing:tokenValue('--ds-ease-emphasized')||'ease'});
  dialogSizeAnimations.set(dialog,animation);
  void animation.finished.catch(()=>{}).then(()=>{if(dialogSizeAnimations.get(dialog)===animation)dialogSizeAnimations.delete(dialog);});
  return duration;
 };
}
