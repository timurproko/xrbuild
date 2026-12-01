// Shared, framework-neutral navigation. Maintenance choices are explicit one-shot actions.
import {openFloating} from './design-system.js';
import {isRetiredHandsTool} from './hands-routes.js';
import {rebuildHostInPlace,updateInPlace} from './rebuild-dialog.js';
import {mountAppRunHeader} from './app-run-header.js';
export {rebuildHostInPlace,updateInPlace};
export const MAINTENANCE_ACTIONS = Object.freeze([
  Object.freeze({id:'restart',label:'Restart'}),
  Object.freeze({id:'rebuild',label:'Rebuild'}),
  Object.freeze({id:'update',label:'Update'}),
]);
/** Move existing label nodes into menu order, preserving their slots, bindings and unrelated header content. */
export function orderMaintenanceLabels(header, order = MAINTENANCE_ACTIONS.map(item=>item.id)) {
  const labels = [...header.children].filter(node=>node.dataset.maintenance && order.includes(node.dataset.maintenance));
  const sorted = order.flatMap(id=>labels.filter(node=>node.dataset.maintenance === id));
  if (labels.every((node,index)=>node === sorted[index])) return;
  const doc = header.ownerDocument, focused = doc.activeElement;
  const restoreFocus = labels.some(node=>node.contains(focused));
  const slots = labels.map(node=>{const slot=doc.createComment('maintenance label');node.before(slot);return slot;});
  sorted.forEach((node,index)=>slots[index].replaceWith(node));
  if (restoreFocus) focused.focus({preventScroll:true});
}
export function panelOrigin(value) {
  try { const u=new URL(value);return u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)&&u.port&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash?u.origin:null; } catch { return null; }
}
export function panelDestination(origin,page) {
  const safe=panelOrigin(origin);if(!safe)throw new Error('Invalid local panel origin');
  const u=new URL(safe);if(page==='projects')u.pathname='/';
  else if(page==='plugins')u.pathname='/plugins/';
  else if(page==='settings')u.pathname='/settings/';
  else if(page==='hands')u.pathname='/hands/';
  else if(page==='calibration')u.pathname='/calibration/';
  else if(page==='debug')u.pathname='/debug/';
  else if(page==='design-system')u.pathname='/design';
  else if(['rebuild','restart','update'].includes(page))u.searchParams.set('maintenance',page);
  else throw new Error('Unknown panel destination');return u.href;
}
export function toolDestination(url,origin,passPanelOrigin=true) {
  const safe=panelOrigin(origin),u=new URL(url);
  if(!safe||u.protocol!=='http:'||!['127.0.0.1','localhost'].includes(u.hostname)||!u.port||u.username||u.password)throw new Error('Invalid local tool destination');
  if(passPanelOrigin)u.searchParams.set('xrbuildPanel',safe);return u.href;
}
export function managedToolDestination(route,origin) {
  const safe=panelOrigin(origin);
  if(!safe||typeof route!=='string'||!/^\/(?:[a-z][a-z0-9-]*\/)+$/.test(route)||['/calibration/','/debug/','/charts/','/hands/','/hand-tracking/','/api/','/plugins/','/settings/','/preview/','/vendor/','/sdk/','/design-system/','/design/'].some(prefix=>route.startsWith(prefix)))throw new Error('Invalid managed tool destination');
  return new URL(route,safe).href;
}
/** A stale panel already has one actionable state: restart to load its newer code. */
/** The panel is briefly unreachable (restarting or updating) rather than refusing the request; background reads just try again. */
export function isPanelUnavailable(error){return error instanceof TypeError&&/fetch|network/i.test(error.message)||error?.status===503||/panel is restarting/i.test(String(error?.message??''));}
/** A request refused because the panel is mid-restart; the restart flow reloads the page, so it is not an error. */
export function isRestartingResponse(error){return error?.status===503&&error?.data?.error==='The panel is restarting';}
export function shouldReportNavigationError(error,panelFreshness) {
  return !!error&&panelFreshness?.outdated!==true;
}
export function requestedNavigation(url) {
  const u=new URL(url),legacyPage=u.searchParams.get('page'),maintenance=u.searchParams.get('maintenance'),jobValue=u.searchParams.get('job');
  u.searchParams.delete('page');u.searchParams.delete('maintenance');u.searchParams.delete('job');
  const routePage=u.pathname==='/plugins'||u.pathname==='/plugins/'?'plugins':u.pathname==='/settings'||u.pathname==='/settings/'?'settings':u.pathname==='/'?'projects':null;
  return {page:['projects','plugins','settings'].includes(legacyPage)?legacyPage:routePage,maintenance:['rebuild','restart','update'].includes(maintenance)?maintenance:null,job:/^[1-9]\d*$/.test(jobValue??'')?Number(jobValue):null,cleanUrl:u.href};
}
/** One menu model for the panel and every standalone workspace tool. */
export function navigationItems(origin,tools=[],current='projects',{maintenance=true}={}) {
  const design=tools.some(tool=>tool.id==='design-system');
  // Debug is a core page shown only while the plugin that exports the debug module is enabled.
  const debug=tools.find(tool=>tool.id==='debug');
  return [{id:'projects',label:'Apps',href:panelDestination(origin,'projects')},
    {id:'hands',label:'Hands',href:panelDestination(origin,'hands')},
    ...(debug?[{id:'debug',label:'Debug',href:panelDestination(origin,'debug'),...(debug.glyph?{glyph:debug.glyph}:{})}]:[]),
    ...tools.filter(tool=>tool.id!=='design-system'&&tool.id!=='hands'&&tool.id!=='calibration'&&tool.id!=='debug'&&!isRetiredHandsTool(tool)).map(t=>({id:t.id,label:t.label,href:t.route?managedToolDestination(t.route,origin):toolDestination(t.url,origin,t.passPanelOrigin!==false)})),
    {id:'plugins',label:'Plugins',href:panelDestination(origin,'plugins')},
    {id:'settings',label:'Settings',href:panelDestination(origin,'settings')},
    {id:'calibration',label:'Cameras',href:panelDestination(origin,'calibration')},
    ...(design?[{id:'design-system',label:'Design',href:panelDestination(origin,'design-system')}]:[]),
    ...(maintenance?[{separator:true}, ...MAINTENANCE_ACTIONS.map(item=>({...item,href:panelDestination(origin,item.id)}))]:[])]
    .map(item=>({...item,current:item.id===current}));
}
export function renderNavigationMenu(menu,{origin,tools=[],current='projects',indicators=false,maintenance=true}={}) {
  const items = navigationItems(origin,tools,current,{maintenance});
  for (const header of menu.ownerDocument.querySelectorAll('.xrb-app-bar')) orderMaintenanceLabels(header,items.filter(item=>item.id).map(item=>item.id));
  menu.replaceChildren();
  const ids={projects:'panel-home',plugins:'plugin-manager-open',settings:'settings-open','design-system':'design-system-open',rebuild:'host-rebuild',restart:'panel-restart',update:'panel-update'};
  for(const item of items){
    const el=document.createElement(item.separator?'hr':'a');
    if(item.separator)el.setAttribute('role','separator');
    else{
      el.setAttribute('role','menuitem');el.dataset.navigation=item.id;el.href=item.href;el.textContent=item.label;
      if(item.glyph){const glyph=document.createElement('span');glyph.className='plugin-symbol-emoji plugin-symbol-tinted xrb-navigation-glyph';glyph.setAttribute('aria-hidden','true');glyph.textContent=item.glyph;el.prepend(glyph,document.createTextNode(' '));}
      if(ids[item.id])el.id=ids[item.id];if(item.current)el.setAttribute('aria-current','page');
      if(indicators&&['rebuild','restart','update'].includes(item.id)){const dot=document.createElement('span');dot.className=item.id==='restart'?'menu-dot':item.id==='update'?'menu-dot update':'menu-dot rebuild';dot.id=item.id==='rebuild'?'host-rebuild-dot':item.id==='update'?'panel-update-dot':'panel-restart-dot';dot.hidden=true;dot.setAttribute('aria-hidden','true');el.append(dot);}
    }
    menu.append(el);
  }
}
/** Shared advisory indicator; starting Update is always the existing explicit action. */
export function renderRemoteUpdate(menu, status, activate) {
  const header = menu.ownerDocument.querySelector?.('.xrb-app-bar');
  if (!header) return;
  let chip = header.querySelector('[data-maintenance="update"]');
  if (!chip) {
    chip = menu.ownerDocument.createElement('span');chip.className = 'chip update';chip.dataset.maintenance = 'update';
    (header.querySelector('[data-header-status]') ?? header.querySelector('.spacer') ?? header.querySelector('.xrb-run-control'))?.before(chip);
    if (!chip.isConnected) header.append(chip);
    orderMaintenanceLabels(header);
  }
  chip.textContent = 'Update';chip.hidden = !status?.available;
  chip.setAttribute('role', 'button');chip.tabIndex = 0;
  chip.title = ['core','workspace'].filter(role => status?.[role]?.available)
    .map(role => `${role}: origin/${status[role].branch}, checked ${new Date(status[role].checkedMs).toLocaleTimeString()}`).join('\n');
  chip.onclick = () => { if (!chip.hidden) activate(); };
  chip.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault();chip.click(); } };
  const dot = menu.querySelector('#panel-update-dot');if (dot) dot.hidden = !status?.available;
}
function restartDialog(){let dialog=document.querySelector('[data-xrb-restart-dialog]');if(dialog)return dialog;dialog=document.createElement('dialog');dialog.className='xrb-dialog xrb-progress-dialog';dialog.dataset.xrbRestartDialog='';dialog.setAttribute('aria-labelledby','xrb-restarting-title');dialog.setAttribute('aria-describedby','xrb-restarting-message');dialog.innerHTML='<div class="xrb-progress-status"><span class="xrb-progress-spinner" data-xrb-restart-spinner aria-hidden="true"></span><div><h3 id="xrb-restarting-title" data-xrb-restart-title>Restarting</h3><p id="xrb-restarting-message" class="muted" data-xrb-restart-message role="status">The page will reload when it is ready.</p></div></div><div class="row ask-buttons" data-xrb-restart-actions hidden><span class="spacer"></span><button type="button" data-xrb-restart-close>Close</button></div>';dialog.addEventListener('cancel',event=>event.preventDefault());dialog.querySelector('[data-xrb-restart-close]').addEventListener('click',()=>dialog.close());document.body.append(dialog);return dialog;}
function restartFailed(dialog,message){dialog.querySelector('[data-xrb-restart-spinner]').hidden=true;dialog.querySelector('[data-xrb-restart-title]').textContent='Restart failed';dialog.querySelector('[data-xrb-restart-message]').textContent=message;dialog.querySelector('[data-xrb-restart-actions]').hidden=false;}
export function isReplacementPanel(previous,ping){if(ping?.app!=='xrb-control-panel')return false;const before=typeof previous?.instanceId==='string'?previous.instanceId:'';if(before)return typeof ping.instanceId==='string'&&ping.instanceId!==before;return Number.isInteger(previous?.pid)&&Number.isInteger(ping.pid)&&ping.pid!==previous.pid;}
export function replaceActiveDocument(target=location){target.replace(target.href);}
/** force:false never stops a running app or active panel work: a busy panel resolves 'busy' and the dialog closes. */
export async function restartPanelInPlace(origin=location.origin,{force=true}={}){const safe=panelOrigin(origin);if(!safe)throw new Error('Invalid local panel origin');const dialog=restartDialog();dialog.querySelector('[data-xrb-restart-spinner]').hidden=false;dialog.querySelector('[data-xrb-restart-title]').textContent='Restarting';dialog.querySelector('[data-xrb-restart-message]').textContent='The page will reload when it is ready.';dialog.querySelector('[data-xrb-restart-actions]').hidden=true;if(!dialog.open)dialog.showModal();const minimumUntil=Date.now()+1500;let result;try{const response=await fetch(new URL('/api/restart',safe),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({confirm:force})}),body=await response.json().catch(()=>({}));if(!force&&response.status===409){dialog.close();return 'busy';}if(!response.ok)throw new Error(body.error||`Restart failed (${response.status})`);result=body;}catch(error){restartFailed(dialog,error instanceof Error?error.message:String(error));return;}const deadline=Date.now()+30_000;while(Date.now()<deadline){await new Promise(resolve=>setTimeout(resolve,250));try{const response=await fetch(new URL('/api/ping',safe),{cache:'no-store'});if(!response.ok)continue;const ping=await response.json();if(isReplacementPanel(result,ping)){await new Promise(resolve=>setTimeout(resolve,Math.max(0,minimumUntil-Date.now())));dialog.close();try{replaceActiveDocument();}catch(error){dialog.showModal();restartFailed(dialog,error instanceof Error?error.message:String(error));}return 'restarted';}}catch{/* The server is briefly unavailable between processes. */}}restartFailed(dialog,'The restart is taking longer than expected. Close this dialog and choose Restart to try again.');}

export function menuKeyboard(event,menu,close) {
  if(event.key==='Escape'){event.preventDefault();close();return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  const items=[...menu.querySelectorAll('[role="menuitem"]')].filter(el=>!el.disabled&&!el.hidden),at=items.indexOf(menu.ownerDocument.activeElement);
  if(!items.length)return;event.preventDefault();
  const next=event.key==='Home'?0:event.key==='End'?items.length-1:at<0?0:(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
  items[next].focus();
}
/** Standalone tools keep native-camera framing/CORS policy unchanged: ordinary same-tab links. */
export function mountToolNavigation(button,menu,{origin,tools,current,maintenance=true,discover=true}) {
  const events=new AbortController(),signal=events.signal;
  renderNavigationMenu(menu,{origin,tools,current,indicators:maintenance,maintenance});
  // Registered tools share the panel's full navigation (including Dev-only entries), not a hardcoded subset.
  const safe=panelOrigin(origin);
  let remoteStatus = null;
  const showRemote = () => renderRemoteUpdate(menu, remoteStatus, () => { close();void updateInPlace(origin); });
  const refreshRemote = () => { if (safe === location.origin && maintenance) void fetch(new URL('/api/update/available',safe),{cache:'no-store',signal})
    .then(response => response.ok ? response.json() : null).then(status => { if (!signal.aborted) { remoteStatus=status;showRemote(); } }).catch(()=>{}); };
  const remoteTimer = maintenance ? setInterval(refreshRemote,30000) : null;
  // Every tool page shows a running app's status and Stop in its header.
  const disposeAppRun = maintenance && safe === location.origin ? mountAppRunHeader(button.closest('.xrb-app-bar, .top')) : () => {};
  refreshRemote();
  if(discover&&safe)void fetch(new URL('/api/navigation',safe),{cache:'no-store',signal}).then(async response=>{
    if(!response.ok)return;
    const data=await response.json();if(signal.aborted||!Array.isArray(data.tools))return;
    const focused=menu.contains(document.activeElement)?document.activeElement?.dataset.navigation:null;
    renderNavigationMenu(menu,{origin,tools:data.tools,current,indicators:maintenance,maintenance});
    if (maintenance) showRemote();
    if(focused)menu.querySelector(`[data-navigation="${CSS.escape(focused)}"]`)?.focus();
  }).catch(()=>{/* Existing local links remain usable when discovery is unavailable. */});
  const close=()=>{menu.hidden=true;button.setAttribute('aria-expanded','false');};
  const dismiss=()=>{close();button.focus();};
  button.addEventListener('click',()=>{if(!menu.hidden){close();return;}openFloating(menu,{anchor:button});button.setAttribute('aria-expanded','true');menu.querySelector('[aria-current="page"]')?.focus();},{signal});
  button.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(menu.hidden)button.click();menu.querySelector('[role="menuitem"]')?.focus();}},{signal});
  menu.addEventListener('keydown',e=>menuKeyboard(e,menu,dismiss),{signal});
  menu.addEventListener('click',e=>{const item=e.target.closest('[data-navigation]'),action=item?.dataset.navigation;if(['restart','rebuild','update'].includes(action)&&safe!==location.origin){close();return;}if(action==='update'){e.preventDefault();if(item.getAttribute('aria-disabled')==='true')return;close();void updateInPlace(origin);return;}if(action==='restart'||action==='rebuild'){e.preventDefault();close();void (action==='restart'?restartPanelInPlace(origin):rebuildHostInPlace(origin));return;}if(e.target.closest('[aria-current="page"]'))e.preventDefault();close();},{signal});
  document.addEventListener('click',e=>{if(!button.contains(e.target)&&!menu.contains(e.target))close();},{signal});
  addEventListener('resize',close,{signal});return ()=>{events.abort();disposeAppRun();if(remoteTimer)clearInterval(remoteTimer);menu.replaceChildren();close();};
}
