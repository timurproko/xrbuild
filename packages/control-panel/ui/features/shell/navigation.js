// Shared, framework-neutral navigation. Maintenance choices are explicit one-shot actions.
import {openFloating} from '../../design-system/design-system.js';
import {isRetiredHandsTool} from '../../shared/models/hands-routes.ts';
import {rebuildHostInPlace,updateInPlace} from '../console/rebuild-dialog.ts';
import {mountAppRunHeader} from '../apps/app-run-header.js';
import {mountStatusBar} from '../console/status-bar.js';
import {isPanelUnavailable,isRestartUndelivered} from '../../shared/models/panel-availability.ts';
import { waitForRestart } from './restart-wait.js';
import { beginAway, endAway, watchRestart, watchingRestart } from './panel-away.js';
import { swapPage } from './panel-swap.js';
import { mountSectionPrerender } from './section-prerender.js';
import { toast } from '../../design-system/enhancers/toast.js';
import { preparationMessage } from '../../design-system/enhancers/preparation-progress.js';
export { isReplacementPanel } from './restart-wait.js';
export {rebuildHostInPlace,updateInPlace};
export const MAINTENANCE_ACTIONS = Object.freeze([
  Object.freeze({id:'restart',label:'Restart'}),
  Object.freeze({id:'rebuild',label:'Rebuild'}),
  Object.freeze({id:'update',label:'Update'}),
]);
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
  else if(['rebuild','rebuild-all','restart','update'].includes(page))u.searchParams.set('maintenance',page);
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
export { isPanelUnavailable } from '../../shared/models/panel-availability.ts';
/** A request refused because the panel is mid-restart; the restart flow reloads the page, so it is not an error. */
export function isRestartingResponse(error){return error?.status===503&&error?.data?.error==='The panel is restarting';}
export function shouldReportNavigationError(error,panelFreshness) {
  return !!error&&panelFreshness?.outdated!==true;
}
export function requestedNavigation(url) {
  const u=new URL(url),legacyPage=u.searchParams.get('page'),maintenance=u.searchParams.get('maintenance'),jobValue=u.searchParams.get('job');
  u.searchParams.delete('page');u.searchParams.delete('maintenance');u.searchParams.delete('job');
  const routePage=u.pathname==='/plugins'||u.pathname==='/plugins/'?'plugins':u.pathname==='/settings'||u.pathname==='/settings/'?'settings':u.pathname==='/'?'projects':null;
  return {page:['projects','plugins','settings'].includes(legacyPage)?legacyPage:routePage,maintenance:['rebuild','rebuild-all','restart','update'].includes(maintenance)?maintenance:null,job:/^[1-9]\d*$/.test(jobValue??'')?Number(jobValue):null,cleanUrl:u.href};
}
/** One menu model for the panel and every standalone workspace tool. */
export function navigationItems(origin,tools=[],current='projects',{maintenance=true}={}) {
  const design=tools.some(tool=>tool.id==='design-system');
  // Debug is a core page shown only while the plugin that exports the debug module is enabled.
  const debug=tools.some(tool=>tool.id==='debug');
  return [{id:'projects',label:'Apps',href:panelDestination(origin,'projects')},
    {id:'hands',label:'Hands',href:panelDestination(origin,'hands')},
    ...(debug?[{id:'debug',label:'Debug',href:panelDestination(origin,'debug')}]:[]),
    ...tools.filter(tool=>tool.id!=='design-system'&&tool.id!=='hands'&&tool.id!=='calibration'&&tool.id!=='debug'&&!isRetiredHandsTool(tool)).map(t=>({id:t.id,label:t.label,href:t.route?managedToolDestination(t.route,origin):toolDestination(t.url,origin,t.passPanelOrigin!==false)})),
    {id:'plugins',label:'Plugins',href:panelDestination(origin,'plugins')},
    {id:'settings',label:'Settings',href:panelDestination(origin,'settings')},
    {id:'calibration',label:'Cameras',href:panelDestination(origin,'calibration')},
    ...(design?[{id:'design-system',label:'Design',href:panelDestination(origin,'design-system')}]:[]),
    // Restart, Rebuild and Update live in the status bar along the bottom (status-bar.js), and Rebuild all in its More
    // menu (the three dots first on its left), not in this menu.
    ]
    .map(item=>({...item,current:item.id===current}));
}
export function renderNavigationMenu(menu,{origin,tools=[],current='projects',indicators=false,maintenance=true}={}) {
  const items = navigationItems(origin,tools,current,{maintenance});
  menu.replaceChildren();
  const ids={projects:'panel-home',plugins:'plugin-manager-open',settings:'settings-open','design-system':'design-system-open',rebuild:'host-rebuild','rebuild-all':'host-rebuild-all',restart:'panel-restart',update:'panel-update'};
  for(const item of items){
    const el=document.createElement(item.separator?'hr':'a');
    if(item.separator)el.setAttribute('role','separator');
    else{
      el.setAttribute('role','menuitem');el.dataset.navigation=item.id;el.href=item.href;el.textContent=item.label;
      if(ids[item.id])el.id=ids[item.id];if(item.current)el.setAttribute('aria-current','page');
    }
    menu.append(el);
  }
}
/** Shared advisory indicator: the status bar's Update shows in its colour while new commits are available. */
export function renderRemoteUpdate(menu, status) {
  menu.ownerDocument.xrbStatusBar?.showUpdate(status);
}
const readRestartPing = safe => fetch(new URL('/api/ping', safe), { cache: 'no-store', signal: AbortSignal.timeout(2000) })
  .then(r => r.ok ? r.json() : null).catch(() => null);
/** What the snapshot preparer reports on this origin, or null when no preparation is running there. */
async function readPreparation(safe){try{const response=await fetch(new URL('/api/preparing',safe),{cache:'no-store',signal:AbortSignal.timeout(2000)});if(!response.ok)return null;const state=await response.json();return state?.preparing===true?state:null;}catch{return null;}}
/** The restart failed or took too long: the label gives way to the readable notice, with the one action that can help. */
function restartFailed(message,origin,code){
  endAway(document);
  const notice = code === 'rebuild-required'
    ? {title:'Rebuild needed',message:'Components changed. Rebuild, then restart.',action:{label:'Rebuild',sendsToPanel:true,onClick:()=>{void rebuildHostInPlace(origin).catch(()=>{});}}}
    : code === 'rebuild-running' ? {title:'Rebuild in progress',message}
    : {title:'Restart failed',message,action:{label:'Restart',sendsToPanel:true,onClick:()=>{void restartPanelInPlace(origin).catch(()=>{});}}};
  toast({id:'panel-restart-failed',tone:'err',timeoutMs:0,...notice});
}
/** A restart the panel started itself that did not come back: the page shows Session closed, saying the restart failed. */
function selfRestartFailed(message,origin){
  const bar=document.xrbStatusBar;
  if(!bar?.closeSession){restartFailed(message,origin);return;}
  endAway(document);bar.closeSession({restartFailed:true});
}
/** The old panel stays usable until its transfer event; ping also detects transfer if the stream was lost. */
async function finishRestart(safe,previous,{preparing=null, release=watchRestart(document), selfStarted=false}={}){
  if (!release) return 'restarting';
  const failed = selfStarted ? selfRestartFailed : restartFailed;
  const away = () => beginAway(document);
  const transfer = event => { if (event.detail?.instanceId === previous?.instanceId) away(); };
  document.addEventListener('ds-restart-transfer', transfer);
  try {
    if (preparing) beginAway(document, preparationMessage(preparing));
    else if (previous?.restarting && !previous.restartPreparing) away();
    const outcome=await waitForRestart(safe,previous,{preparing:!!preparing,onAway:away,onPreparing:state=>beginAway(document,preparationMessage(state))});
    if(outcome.state!=='ready'){failed(outcome.message,safe,outcome.code);return;}
    return await swapPage(safe,outcome.ping);
  } catch(error){failed(error instanceof Error?error.message:String(error),safe);}
  finally { document.removeEventListener('ds-restart-transfer', transfer); release(); }
}
/** XR Build restarts by itself (an Update, the background Rebuild, a plugin change, a full restart after its own code
 * changed) and tells its pages as it stops serving: the page keeps what it shows with the Restarting label until the new
 * panel answers, then takes it up once. One that does not answer within the restart wait ends as Session closed, saying
 * the restart failed. Resolves 'restarting' when another restart is already followed here. */
export async function followPanelRestart(origin=location.origin,previous={}){
  const safe=panelOrigin(origin); if(!safe) throw new Error('Invalid local panel origin');
  if(document.xrbPanelRestarting)return 'restarting';
  const release=watchRestart(document);
  if(!release)return 'restarting';
  return finishRestart(safe,{...previous,restarting:true,restartPreparing:false},{release,selfStarted:true});
}
/** force:false never stops a running app or active panel work: a busy panel resolves 'busy' and nothing changes.
 * A panel that is being prepared (a launcher refresh or relaunch from outside the browser) is not a failure: the
 * label stays and the page swaps to the fresh panel by itself. */
export async function restartPanelInPlace(origin=location.origin,{force=true}={}) {
  const safe=panelOrigin(origin); if(!safe) throw new Error('Invalid local panel origin');
  if(document.xrbPanelRestarting)return 'restarting';
  const release = watchRestart(document);
  const request = (body, signal) => fetch(new URL('/api/restart', safe), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal,
  });
  if (!release) {
    if (!force) return 'restarting';
    const current = await readRestartPing(safe);
    if (current?.app !== 'ds-control-panel' || !current.restartPreparing || !current.instanceId || !watchingRestart(document)) return 'restarting';
    // Bind the new confirmation to the still-preparing worker: a queued POST must not restart its replacement.
    const response = await request({ confirm: true, expectedInstanceId: current.instanceId }, AbortSignal.timeout(5000)).catch(() => null);
    if (response && !response.ok && response.status !== 503) {
      const body = await response.json().catch(() => null), after = await readRestartPing(safe);
      if (after?.instanceId === current.instanceId && after.restartPreparing)
        toast({ id: 'panel-restart-confirmation', title: 'Restart still pending', message: body?.error || 'The panel could not confirm the new work.' });
    }
    return 'restarting';
  }
  let response;
  try {
    try{response=await request({ confirm: force });}
    catch(error){
      // No answer at all: the server may be between the old process and the preparer. A preparation that answers now is
      // followed, not failed. A panel's own refusal (an HTTP status) is reported as it is.
      const preparing=await readPreparation(safe);
      if(preparing)return await finishRestart(safe,null,{preparing,release});
      // Neither the panel nor a preparation answers: the panel stopped. The status bar shows Session closed and reloads
      // the page once the panel is back, rather than reporting the browser's network error as a failed restart.
      const bar=document.xrbStatusBar;
      if(bar?.closeSession){endAway(document);bar.closeSession();return 'closed';}
      throw error;
    }
    const body=await response.json().catch(()=>({}));
    if(body?.preparing===true)return await finishRestart(safe,null,{preparing:await readPreparation(safe)??{preparing:true},release});
    const code = body?.details?.code;
    if(!force&&response.status===409&&code!=='rebuild-required'&&code!=='rebuild-running'){endAway(document);return 'busy';}
    if(!response.ok){restartFailed(body?.error||`Restart failed (${response.status})`,safe,code);return;}
    return await finishRestart(safe,body,{release});
  } catch(error) { restartFailed(error instanceof Error?error.message:String(error),safe); return; }
  finally { release(); }
}
/** Rebuild waits for the same panel to become idle; Update's activation is owned by the server instead. */
export async function restartPanelWhenIdle(origin=location.origin, { onWaiting = () => {},
  pause = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  const safe = panelOrigin(origin); if (!safe) throw new Error('Invalid local panel origin');
  let instanceId;
  const follow = previous => finishRestart(safe, previous);
  for (;;) {
    // An automatic Rebuild restart never confirms work or starts another switch while one is already followed.
    if (document.xrbPanelRestarting || watchingRestart(document)) return 'restarting';
    const current = await readRestartPing(safe);
    if (!current?.instanceId) return instanceId ? follow({ instanceId }) : { refused: 'Could not reach the panel to restart it.' };
    instanceId ??= current.instanceId;
    if (current.instanceId !== instanceId) return follow({ instanceId });
    const request = { confirm: false, ifIdle: true, expectedInstanceId: instanceId };
    let response;
    try {
      response = await fetch(new URL('/api/restart', safe), { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request), signal: AbortSignal.timeout(5000) });
    } catch { return follow(current); } // The POST may have been accepted; observe, never repeat it against a different panel.
    const body = await response.json().catch(() => ({}));
    if (response.status === 409 && body?.details?.retryWhenIdle === true) {
      onWaiting(body.error ?? '');
      await pause(1000); continue;
    }
    if (response.ok) return follow({ ...current, ...body });
    // A request the front still held as XR Build restarted fully was not started: that restart is followed instead.
    if (response.status === 503 && (body?.error === 'The panel is restarting' || isRestartUndelivered({ data: body }))) return follow({ ...current, restarting: true });
    const after = await readRestartPing(safe);
    if (after?.instanceId && after.instanceId !== instanceId) return follow(current);
    return { refused: body?.error || `Restart failed (${response.status})` };
  }
}
/** An open page whose server went into preparation (started outside the browser) shows that preparation and then
 * loads from the fresh panel, instead of offering a Restart that cannot work. Resolves false when nothing is preparing. */
export async function followPanelPreparation(origin=location.origin,state=null) {
  const safe=panelOrigin(origin); if(!safe) throw new Error('Invalid local panel origin');
  if(document.xrbPanelRestarting)return false;
  const preparing=state?.preparing===true?state:await readPreparation(safe);
  if(!preparing)return false;
  return finishRestart(safe,null,{preparing});
}

import { menuKeyboard } from '../../design-system/enhancers/menu-keyboard.js';
export { menuKeyboard };
/** Standalone tools keep native-camera framing/CORS policy unchanged: ordinary same-tab links. */
export function mountToolNavigation(button,menu,{origin,tools,current,maintenance=true,discover=true}) {
  const events=new AbortController(),signal=events.signal;
  // Registered tools share the panel's full navigation (including Dev-only entries), not a hardcoded subset. A tool on
  // another origin shows no Rebuild all: maintenance is reached on the panel itself.
  const safe=panelOrigin(origin),local=maintenance&&safe===location.origin;
  renderNavigationMenu(menu,{origin,tools,current,indicators:maintenance,maintenance:local});
  // Restart, Rebuild and Update: the status bar along the bottom, kept current from the panel's status routes.
  const statusBar = maintenance && safe === location.origin
    ? mountStatusBar(document,{origin:safe,actions:{restart:()=>restartPanelInPlace(origin),rebuild:()=>rebuildHostInPlace(origin),rebuildAll:()=>rebuildHostInPlace(origin,{all:true}),update:()=>updateInPlace(origin)}})
    : null;
  // Every tool page shows a running app's status and Stop in its header.
  const disposeAppRun = maintenance && safe === location.origin ? mountAppRunHeader(button.closest('.ds-app-bar, .top')) : () => {};
  const setTools=next=>{
    if(signal.aborted)return;
    const focused=menu.contains(document.activeElement)?document.activeElement?.dataset.navigation:null;
    renderNavigationMenu(menu,{origin,tools:next,current,indicators:maintenance,maintenance:local});
    if(focused)menu.querySelector(`[data-navigation="${CSS.escape(focused)}"]`)?.focus();
  };
  if(discover&&safe)void fetch(new URL('/api/navigation',safe),{cache:'no-store',signal}).then(async response=>{
    if(!response.ok)return;
    const data=await response.json();if(Array.isArray(data.tools))setTools(data.tools);
  }).catch(()=>{/* Existing local links remain usable when discovery is unavailable. */});
  // The sections a click would open load out of sight while the menu is open (section-prerender.js).
  const prerender=mountSectionPrerender(menu);
  const close=()=>{menu.hidden=true;button.setAttribute('aria-expanded','false');};
  const dismiss=()=>{close();button.focus();};
  button.addEventListener('click',()=>{if(!menu.hidden){close();return;}openFloating(menu,{anchor:button});button.setAttribute('aria-expanded','true');menu.querySelector('[aria-current="page"]')?.focus();},{signal});
  button.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(menu.hidden)button.click();menu.querySelector('[role="menuitem"]')?.focus();}},{signal});
  menu.addEventListener('keydown',e=>menuKeyboard(e,menu,dismiss),{signal});
  menu.addEventListener('click',e=>{const item=e.target.closest('[data-navigation]'),action=item?.dataset.navigation;if(['restart','rebuild','rebuild-all','update'].includes(action)&&safe!==location.origin){close();return;}if(action==='rebuild-all'){e.preventDefault();close();void rebuildHostInPlace(origin,{all:true});return;}if(action==='update'){e.preventDefault();if(item.getAttribute('aria-disabled')==='true')return;close();void updateInPlace(origin);return;}if(action==='restart'||action==='rebuild'){e.preventDefault();close();void (action==='restart'?restartPanelInPlace(origin):rebuildHostInPlace(origin));return;}if(e.target.closest('[aria-current="page"]'))e.preventDefault();close();},{signal});
  document.addEventListener('click',e=>{if(!button.contains(e.target)&&!menu.contains(e.target))close();},{signal});
  addEventListener('resize',close,{signal});
  // A page that discovers its own tools redraws the menu through setTools. Disposing and mounting again would replace the
  // shared status bar, whose new Restart, Rebuild and Update stay hidden until it has read the status routes again.
  return Object.assign(()=>{events.abort();prerender.dispose();disposeAppRun();statusBar?.dispose();menu.replaceChildren();close();},{setTools});
}
