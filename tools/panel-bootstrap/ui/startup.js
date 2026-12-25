import {iconSvg, setProgressTitle} from '/design-system/design-system.js';
import {installJobLogCopy} from '/design-system/enhancers/job-log.js';
const $ = selector => document.querySelector(selector);
const dialog = $('dialog'), token = location.hash.slice(1);
let snapshot, working = true, stopped = false, switching = false;
$('#startup-copy').innerHTML = iconSvg('copy');
installJobLogCopy($('#startup-copy'), () => `${snapshot?.message || ''}\n${snapshot?.logFile || ''}\n${snapshot?.output || ''}`);
$('.xrb-progress-check').innerHTML = iconSvg('check-circle');
$('.xrb-progress-error').innerHTML = iconSvg('error-circle');
dialog.showModal();
async function api(route, method = 'GET') {
  const response = await fetch(route, {method, headers:{authorization:`Bearer ${token}`}, cache:'no-store'});
  const body = await response.json(); if (!response.ok) throw Error(body.error || `Startup request failed (${response.status})`); return body;
}
// Startup's real phases in order, by the coordinator state that runs each; waiting comes before the page starts setup,
// so it counts as the check. The total stays four when a ready checkout skips installation, as Update keeps its total.
const STEPS = ['checking', 'installing', 'starting', 'ready'];
function render(state) {
  snapshot = state; working = !['failed','ready','confirm','cancelled'].includes(state.state);
  const failed = state.state === 'failed', confirm = state.state === 'confirm';
  $('.xrb-progress-status-icon').dataset.state = failed ? 'failed' : state.state === 'ready' ? 'done' : 'running';
  const at = STEPS.indexOf(state.state === 'waiting' ? 'checking' : state.state) + 1;
  // A port question and closing another program keep the coordinator's titles: they name what may be stopped.
  if (state.title || failed) $('#startup-title').textContent = state.title || 'XR Build could not start';
  else setProgressTitle($('#startup-title'), 'Starting', at ? {at, total:STEPS.length} : null);
  $('#startup-message').textContent = state.message;
  switching ||= !!state.switching;
  const output = $('#startup-output'), following = output.scrollHeight - output.scrollTop - output.clientHeight < 40;
  output.textContent = state.output || 'Waiting for output…'; if (following) output.scrollTop = output.scrollHeight;
  $('#startup-retry').hidden = !failed; $('#startup-close').disabled = working; $('#startup-close').hidden = confirm;
  $('#startup-keep').hidden = !confirm; $('#startup-switch').hidden = !confirm;
  // Only a failure needs a next step here; running progress speaks for itself.
  $('#startup-hint').hidden = !failed;
  $('#startup-hint').textContent = failed ? 'Fix the reported problem, then choose Retry.' : '';
}
function disconnected(error) {
  render({...snapshot, state:'failed', message:`Cannot reach setup: ${error.message}. Reopen the shortcut to reconnect.`, output:snapshot?.output || ''});
  $('#startup-retry').hidden = true;
}
dialog.addEventListener('cancel', event => {
  if (working || snapshot?.state === 'confirm') event.preventDefault();
  if (snapshot?.state === 'confirm') $('#startup-keep').click();
});
function finish(message) {
  stopped = true; dialog.close(); $('main .xrb-spinner').hidden = true; $('main p').textContent = message;
}
$('#startup-keep').addEventListener('click', async () => {
  try { await api('/api/keep','POST'); finish('Nothing was stopped. You can close this tab.'); }
  catch (error) { disconnected(error); }
});
$('#startup-switch').addEventListener('click', async () => {
  switching = true; $('#startup-hint').hidden = true;
  $('#startup-switch').disabled = true; $('#startup-keep').disabled = true;
  try { await api('/api/switch','POST'); }
  catch (error) { disconnected(error); }
  finally { $('#startup-switch').disabled = false; $('#startup-keep').disabled = false; }
});
$('#startup-retry').addEventListener('click', async () => {
  $('#startup-retry').disabled = true;
  try { await api('/api/retry','POST'); } catch (error) { disconnected(error); }
  finally { $('#startup-retry').disabled = false; }
});
$('#startup-close').addEventListener('click', async () => {
  try { await api('/api/close','POST'); finish('Setup closed. You can close this tab or reopen the shortcut to try again.'); }
  catch (error) { disconnected(error); }
});
async function follow() {
  try {
    const state = await api('/api/state'); render(state);
    if (state.state === 'cancelled') { finish(state.message); return; }
    if (state.state === 'ready') {
      const destination = new URL(state.url);
      if (destination.protocol !== 'http:' || destination.hostname !== '127.0.0.1' || !destination.port || destination.pathname !== '/' || destination.search || destination.hash || destination.username || destination.password) throw Error('Invalid panel destination');
      stopped = true; await api('/api/close','POST'); location.replace(destination.href); return;
    }
    if (state.state === 'waiting') {
      // Let the modal paint before work begins; repeated/reloaded requests cannot restart it.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await api('/api/start','POST');
    }
  } catch (error) { disconnected(error); }
  if (!stopped) setTimeout(follow, 350);
}
if (/^[a-f0-9]{64}$/.test(token)) void follow();
else { stopped = true; disconnected(Error('Invalid setup session. Reopen the shortcut.')); }
