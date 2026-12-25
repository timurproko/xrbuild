// The Design page: the component library. One sidebar of components and the page of the one selected, addressed as
// /design?page=<id>.
import { createRoot } from 'react-dom/client';
import { pageLoading } from '/features/shell/page-loading.js';
import { setPageIdentity, enhanceSelects, enhanceHelpText, installDropdowns, installIcons, installNumberSteppers, installRanges, installTabs, installTooltips } from '/design-system/design-system.js';
import { mountToolNavigation, panelOrigin, type ToolLink } from '/features/shell/navigation.js';
import { openPanelSetupHelp } from '/features/hands/hands-mesh-setup.js';
import { DESIGN_SETUP_HELP } from './fixtures/preview-help.js';
import { LibraryShell } from './library-shell.tsx';
import { legacyPage } from './legacy.ts';
import { DEFAULT_PAGE, pageById } from './pages.ts';

const query = new URLSearchParams(location.search);
const origin = panelOrigin(query.get('xrbuildPanel')) ?? location.origin;

window.addEventListener('message', async event => {
  const frame = [...document.querySelectorAll<HTMLIFrameElement>('iframe[data-fixture="prerequisite-setup"]')].find(item => item.contentWindow === event.source), port = event.ports[0];
  if (event.origin !== location.origin || !frame || !port || event.data?.type !== DESIGN_SETUP_HELP || Object.keys(event.data).length !== 1) return;
  try { await openPanelSetupHelp('design:prerequisite-setup'); port.postMessage({ opened: true }); }
  catch { port.postMessage({ opened: false }); }
  finally { port.close(); }
});

const designLink = { id: 'design-system', label: 'Design', url: new URL('/design', origin).href };
// A standalone preview returns to the real panel for maintenance; never issue cross-origin mutations.
document.querySelector('#panel-menu')!.addEventListener('click', event => {
  const action = (event.target as Element).closest<HTMLElement>('[data-navigation]')?.dataset.navigation;
  if (origin !== location.origin && ['restart', 'rebuild', 'rebuild-all', 'update'].includes(action ?? '')) event.stopImmediatePropagation();
}, { capture: true });
const designTools = (tools: readonly ToolLink[] = []) => [...tools.filter(tool => tool.id !== 'design-system'), designLink];
const navigation = mountToolNavigation(document.querySelector<HTMLElement>('#panel-menu-button')!, document.querySelector<HTMLElement>('#panel-menu')!, {
  origin, current: 'design-system', discover: false, tools: designTools(),
});
// Discovery is read-only; explicit shell menu actions use real shared maintenance handlers.
void fetch('/api/navigation', { cache: 'no-store' }).then(async response => {
  if (!response.ok) return;
  const data = await response.json();
  if (Array.isArray(data.tools)) navigation.setTools(designTools(data.tools));
}).catch(() => { /* Keep basic app navigation available if discovery is unavailable. */ });

const identity = () => setPageIdentity('Design', '🎨', getComputedStyle(document.documentElement).getPropertyValue('--xrb-glyph-filter').trim());
identity(); window.addEventListener('xrb-theme-change', identity);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', identity);

const requested = pageById(query.get('page'))?.id ?? pageById(legacyPage(query.get('case'), query.get('state')))?.id ?? DEFAULT_PAGE;
const address = (id: string) => {
  const values = new URLSearchParams({ page: id });
  if (origin !== location.origin) values.set('xrbuildPanel', origin);
  return `${location.pathname}?${values}`;
};

// The shared enhancers watch the document, so tiles drawn later are finished too.
enhanceSelects(document); installDropdowns(document); installNumberSteppers(document); installRanges(document); installTabs(document); installTooltips(document); installIcons(document); enhanceHelpText(document);
history.replaceState(null, '', address(requested));
const root = document.querySelector('#design-layout')!;
const loading = pageLoading!;
loading.track(async () => {
  createRoot(root).render(<LibraryShell initial={requested} onSelect={id => history.pushState(null, '', address(id))} />);
  await new Promise<void>(resolve => new MutationObserver((_, observer) => {
    if (root.querySelector('.design-page, [role="alert"]')) { observer.disconnect(); resolve(); }
  }).observe(root, { childList: true, subtree: true }));
  document.documentElement.dataset.fixtureReady = 'true';
}).then(() => loading.finish());
