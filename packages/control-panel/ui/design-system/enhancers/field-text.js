import { inReactRoot } from '../../shared/react-root.js';

/** Shared field wrapper: callers supply trusted label/control HTML; user hint/error copy is escaped here. */
export function renderField(labelHtml,controlHtml,{hint='',error='',tag='label'}={}) {
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // tag:'div' groups several controls whose own labels name them, so hovering one never highlights another.
  return `<${tag} class="xrb-field-label">${labelHtml}${controlHtml}${hint?`<span class="xrb-help">${escape(hint)}</span>`:''}${error?`<span class="xrb-help field-error">${escape(error)}</span>`:''}</${tag}>`;
}

/** Progress sits after a dialog's title in brackets as the current step of the total, (2/5), as builds and Preparing workspace show it;
 * never an elapsed time or a percentage, and nothing when the total is unknown. */
/** A switch with its two positions named on its sides: `off` on the left and `on` on the right, both in one fixed muted style (the switch shows the state). `reversed` mirrors the control so the on position and its label sit on the left (e.g. 2D | 3D where 2D is on). */
export function switchWithSides(inputHtml,{off='',on='',reversed=false}={}){const text=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);const side=(which,label)=>label?`<span class="xrb-switch-side" data-side="${which}" aria-hidden="true">${text(label)}</span>`:'';const[left,right]=reversed?[side('on',on),side('off',off)]:[side('off',off),side('on',on)];return`<span class="xrb-switch xrb-switch-sides${reversed?' xrb-switch-reversed':''}">${left}${inputHtml}${right}</span>`;}

export function progressLabel(progress){const at=progress?.at,total=progress?.total;return Number.isInteger(at)&&Number.isInteger(total)&&total>0&&at>=1&&at<=total?`(${at}/${total})`:'';}

/** The latest `Step X of Y: name` line a job logged (core counts declared install steps that way), or null. */
export function stepProgress(lines=[]){for(let i=lines.length-1;i>=0;i--){const match=/^Step (\d+) of (\d+): ([a-z][a-z0-9-]*)$/.exec(String(lines[i]));if(match)return{at:Number(match[1]),total:Number(match[2]),step:match[3]};}return null;}

export function setProgressTitle(title,text,progress=null){const label=progressLabel(progress);title.textContent=text;if(!label)return;const value=title.ownerDocument.createElement('span');value.className='xrb-title-progress';value.textContent=label;title.append(' ',value);}

export function sentenceText(value){let text=String(value??'').trim();if(!text)return'';text=text.replace(/\p{L}/u,letter=>letter.toLocaleUpperCase());text=text.replace(/[.!?…,;:]*$/u,'')+'.';return text;}

export function normalizeHelp(element){if(inReactRoot(element))return;const next=sentenceText(element.textContent);if(element.textContent!==next)element.textContent=next;}

export function enhanceHelpText(root=document){const apply=node=>{if(node instanceof Element&&node.matches('.xrb-help'))normalizeHelp(node);node.querySelectorAll?.('.xrb-help').forEach(normalizeHelp);};apply(root);const observer=new MutationObserver(records=>{for(const record of records){if(record.type==='characterData')apply(record.target.parentElement);else for(const node of record.addedNodes)if(node instanceof Element)apply(node);}});observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true,characterData:true});return()=>observer.disconnect();}

export function setFieldError(input,message=''){if(!(input instanceof HTMLInputElement||input instanceof HTMLSelectElement||input instanceof HTMLTextAreaElement))return null;const control=input.closest('.dropdown,.xrb-number-control')??input,button=control.querySelector?.('.dropdown-btn'),invalid=!!message;if(invalid){input.setAttribute('aria-invalid','true');button?.setAttribute('aria-invalid','true');}else{input.removeAttribute('aria-invalid');button?.removeAttribute('aria-invalid');}let error=control.nextElementSibling?.matches?.('.xrb-help.field-error')?control.nextElementSibling:null;if(!invalid){error?.remove();return null;}if(!error){error=document.createElement('span');error.className='xrb-help field-error';control.after(error);}error.textContent=message;return error;}

/** Find the same focus target in a rebuilt form, including controls added by the field enhancements. */
export function fieldFocusSelector(active) {
  if (active.id) return `#${CSS.escape(active.id)}`;
  // A card's fold chevron has no id or name: its collapse name, one per card, finds it again.
  if (active.dataset.collapse) return `[data-collapse="${CSS.escape(active.dataset.collapse)}"]`;
  const step = active.dataset.numberStep;
  const field = step ? active.closest('.xrb-number-control')?.querySelector('input[type="number"]')
    : active.type === 'range' && !active.name ? active.closest('.xrb-field-label')?.querySelector('input[type="number"]')
    : active.closest('.dropdown')?.querySelector('input[name]') ?? active;
  if (!field?.name) return;
  const named = `[name="${CSS.escape(field.name)}"]`;
  if (step) return `.xrb-number-control:has(${named}) [data-number-step="${CSS.escape(step)}"]`;
  if (active.type === 'range' && !active.name) return `.xrb-field-label:has(${named}) input[type="range"]`;
  if (active.matches('.dropdown-btn')) return `.dropdown:has(${named}) .dropdown-btn`;
  return named;
}

/** The spinner that follows a row of actions while one of them works: the busy button keeps its label (disabled, aria-busy)
 * and this says what is happening to assistive technology. Put it after the row's last button. */
export function busyAfter(label){const text=String(label??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);return `<span class="xrb-busy-after" role="status"><span class="xrb-spinner xrb-spinner-small" aria-hidden="true"></span><span class="xrb-visually-hidden">${text}</span></span>`;}
