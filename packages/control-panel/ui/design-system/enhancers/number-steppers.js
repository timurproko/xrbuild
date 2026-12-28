import { inReactRoot } from '../../shared/react-root.js';
import { enhanceNumberControl } from './dom-controls.js';

export function numberLabel(input){return input.getAttribute('aria-label')||input.closest('label')?.childNodes[0]?.textContent?.trim()||input.name||input.id||'value';}

export function enhanceNumberInput(input){if(!(input instanceof HTMLInputElement)||input.type!=='number'||inReactRoot(input))return()=>{};return enhanceNumberControl(input,{prefix:'ds',label:numberLabel(input),delegated:true});}

export function installNumberSteppers(root=document){
  const disposers=[];
  const sync=input=>{
    const disabled=input.matches(':disabled,[readonly]');
    input.closest('.ds-number-control')?.querySelectorAll('[data-number-step]').forEach(button=>{
      if(button.disabled!==disabled)button.disabled=disabled;
    });
  };
  const mount=input=>{disposers.push(enhanceNumberInput(input));sync(input);};
  const apply=node=>{if(node instanceof HTMLInputElement&&node.type==='number')mount(node);node.querySelectorAll?.('input[type="number"]').forEach(mount);};
  apply(root);
  const observer=new MutationObserver(records=>{
    for(const record of records){
      if(record.type==='attributes'&&record.target.matches('input[type="number"]'))sync(record.target);
      for(const node of record.addedNodes)if(node instanceof Element)apply(node);
    }
  });
  observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','readonly']});
  const click=event=>{
    const button=event.target.closest?.('[data-number-step]');if(!button||!root.contains(button)||button.matches(':disabled'))return;
    const input=button.closest('.ds-number-control')?.querySelector('input[type="number"]');if(!input||input.matches(':disabled,[readonly]'))return;
    button.dataset.numberStep==='up'?input.stepUp():input.stepDown();input.dispatchEvent(new Event('change',{bubbles:true}));
  };
  root.addEventListener('click',click);
  return()=>{observer.disconnect();root.removeEventListener('click',click);disposers.splice(0).reverse().forEach(dispose=>dispose());};
}
