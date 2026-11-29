import { setRunButtonLabel } from './design-system.js';
import { followStartedJobInPlace } from './rebuild-dialog.js';
import { platformChoiceOf } from './platform-choice.js';

const stored = key => { try { return localStorage.getItem(key); } catch { return null; } };
const choice = (project, name) => {
  const id = project.preferenceKey ?? project.id;
  const platform = platformChoiceOf(project.manifest);
  const value = stored(`panel.${name}.${id}`) ?? stored(`panel.${name}.${project.id}`) ?? stored(`panel.${name}.${project.id}.${platform}`);
  return value === null ? project.runDefaults?.[name] === true || name === 'fullscreen' && project.manifest?.plugins?.desktop?.fullscreen === true : value === '1';
};

/** Explicit launches only; opening Debug never starts an app or prepares components. */
export function mountDebugRun(root, { notify = () => {}, fetch: request = globalThis.fetch } = {}) {
  const button = document.getElementById('debug-start-stop');
  let projects = [], run = null, pending = false, disposed = false, revision = 0;
  const selected = () => projects.find(p => p.id === stored('panel.selected'));
  const eligible = p => p?.manifest?.kind === 'app' && !(p.manifest.target === 'webxr' && p.manifest.platform)
    && (p.entryExists || p.canDev || !!p.manifest.scripts?.build);
  const api = async (method, url, body) => {
    const response = await request(url, { method, cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || `${response.status}`);
    return value;
  };
  const render = () => {
    if (disposed) return;
    const running = run && run.phase !== 'idle', p = selected();
    setRunButtonLabel(button, running ? 'Stop' : 'Start');
    button.disabled = pending || ['starting', 'stopping'].includes(run?.phase) || !running && !eligible(p);
    button.dataset.tooltip = pending ? 'Working' : running ? 'Stop the running app' : p ? `Start ${p.manifest.name}` : 'Select an app on Apps to start';
  };
  const refreshRun = async () => {
    const before = revision, result = await api('GET', '/api/run');
    if (!disposed && before === revision) { run = result.state; render(); }
  };
  const refreshProjects = async () => {
    const result = await api('GET', '/api/projects');
    if (!disposed) { projects = [...result.projects, ...result.archived]; render(); }
  };
  const start = async p => {
    const m = p.manifest, headset = m.target === 'webxr';
    const mode = p.canDev && (!p.entryExists || choice(p, 'dev')) ? 'dev' : 'built';
    const plugins = await api('GET', '/api/plugins');
    const displayDisabled = (plugins.disabled ?? []).some(item => item.role === 'display' && item.name === m.display);
    const desktop = displayDisabled || (m.display ?? 'desktop') === 'desktop';
    const token = headset ? crypto.randomUUID() : null;
    const body = { mode, flat: choice(p, 'flat'), fullscreen: headset || desktop ? choice(p, 'fullscreen') : true,
      monitor: displayDisabled ? 0 : Math.max(0, Number(m.plugins?.desktop?.monitor) || 0),
      ...(headset ? { token } : root.dataset.debugPreset ? { debugPreset: root.dataset.debugPreset } : {}) };
    const endpoint = `/api/projects/${p.id.split('/').map(encodeURIComponent).join('/')}/${headset ? 'preview' : 'run'}`;
    const started = await api('POST', endpoint, body);
    if (headset) { try { sessionStorage.setItem(`panel.previewToken.${p.id}`, token); } catch {} }
    if (['run', 'preview-run'].includes(started?.kind)) await followStartedJobInPlace(location.origin, started, { onRetry: () => start(p) });
  };
  const action = async () => {
    if (button.disabled) return;
    const p = selected(), running = run && run.phase !== 'idle';
    if (!running && !eligible(p)) return;
    pending = true; render();
    try {
      if (running) {
        const projectId = run.projectId;
        await api('POST', '/api/run/stop', {});
        if (projectId) { try { sessionStorage.removeItem(`panel.previewToken.${projectId}`); } catch {} }
      } else await start(p);
    } catch (error) { if (!disposed) notify(error.message, 'warn'); }
    finally { await refreshRun().catch(error => { if (!disposed) notify(error.message, 'warn'); }); pending = false; render(); }
  };
  const events = new EventSource('/api/events');
  const onRun = event => { revision++; run = JSON.parse(event.data); render(); };
  const onProjects = () => { void refreshProjects().catch(error => notify(error.message, 'warn')); };
  const onStorage = event => { if (!event.key || event.key.startsWith('panel.')) render(); };
  const onFocus = () => { void Promise.all([refreshProjects(), refreshRun()]).catch(error => notify(error.message, 'warn')); };
  events.addEventListener('run', onRun); events.addEventListener('projects-changed', onProjects);
  addEventListener('storage', onStorage); addEventListener('focus', onFocus); button.addEventListener('click', action);
  render(); onFocus();
  return () => {
    disposed = true; events.close(); removeEventListener('storage', onStorage); removeEventListener('focus', onFocus); button.removeEventListener('click', action);
  };
}
