import {pageLoading} from '/page-loading.js';
import {setPageIdentity} from '/design-system.js';
import {renderSidebar} from '/design-system/sidebar-render.tsx';
import {initializeComponentDocument, mountComponentCatalog} from './components.js';
import {mountToolNavigation, panelOrigin} from '/navigation.js';
import {openPanelSetupHelp} from '/hands-mesh-setup.js';
import {DESIGN_SETUP_HELP} from './preview-help.js';
const cases = {
  main: {
    title: 'Main', preview: '/design-system/components.html', defaultState: 'all',
    groups: [['Components', [
      ['all', 'All components'], ['typography', 'Typography'], ['actions', 'Buttons and actions'],
      ['fields', 'Fields and controls'], ['navigation', 'Navigation'], ['status', 'Statuses and feedback'],
      ['layout', 'Layout and content'], ['media', 'Media and output'],
    ]]],
  },
  dialogs: {
    title: 'Dialogs', preview: '/design-system/dialogs.html', defaultState: 'confirmation',
    groups: [
      ['Dialogs', [['confirmation', 'Confirmation'], ['question', 'Question'], ['message', 'Message'], ['error', 'Error']]],
      ['Progress', [['loading', 'Loading'], ['progress', 'Progress'], ['success', 'Success'], ['failure', 'Failure']]],
    ],
  },
  'prerequisite-setup': {
    title: 'Prerequisite setup', preview: '/design-system/prerequisite-setup.html', defaultState: 'first-start',
    groups: [['Setup', [
      ['first-start', 'First start'], ['file-chosen', 'File chosen'], ['installing', 'Installing'], ['done', 'Done'], ['failed', 'Failed'],
    ]]],
  },
  'publisher-account': {
    title: 'Publisher account', preview: '/design-system/publisher-account.html', defaultState: 'signed-out',
    groups: [
      ['Settings', [
        ['signed-out', 'Signed out'], ['signing-in', 'Signing in'], ['signed-in', 'Signed in'], ['unavailable', 'Sign-in unavailable'],
        ['prerequisite', 'Prerequisite missing'], ['blocked', 'Prerequisite blocked'],
      ]],
      ['Publish tab', [['result-warning', 'Not configured (warning)'], ['result-error', 'Failure (error)'], ['dropdown', 'Publisher marks']]],
    ],
  },
  'controller-map': {
    title: 'Controller map', preview: '/design-system/controller-map.html', defaultState: 'user',
    groups: [['Schemas', [['user', 'Your schema'], ['built-in', 'Built-in (read-only)'], ['warnings', 'Undeclared and mixed']]]],
  },
  tokens: {
    title: 'Design tokens', preview: '/design-system/tokens.html', defaultState: 'colour',
    groups: [['Tiers', [['colour', 'Primitive: colour'], ['scales', 'Primitive: scales'], ['semantic', 'Semantic and aliases'], ['component', 'Component']]]],
  },
  'install-dependencies': {
    title: 'Install dependencies', preview: '/design-system/install-dependencies.html', defaultState: 'ready',
    groups: [
      ['Checklist', [
        ['missing', 'Everything missing'], ['libraries-ready', 'Libraries ready'], ['partial', 'Some tools installed'],
        ['installing', 'Installing in another session'], ['ready', 'Ready to rebuild'], ['complete', 'All ready'],
        ['failed', 'Installation failed'], ['restart', 'Restart required'], ['blocked', 'Blocked / unsafe state'], ['connection', 'Connection interrupted'],
      ]],
    ],
  },
  'react-blocks': {
    title: 'React blocks', preview: '/design-system/react-blocks.html', defaultState: 'fields',
    groups: [['Primitives', [['buttons', 'Buttons, icons and tooltips'], ['text', 'Text, badges and separators'], ['fields', 'Fields and selects'], ['choices', 'Inputs, checkboxes and radios'], ['controls', 'Switches, numbers and sliders'], ['navigation', 'Tabs and collapse heading']]],
      ['Layout', [['tabs', 'Tab strips'], ['cards', 'Cards, collapsible sections and list rows'], ['layout', 'Stack, flex, grid, panel, section, header, toolbar, sidebar and scroll area'], ['panes', 'Split pane and resizable panel']]]],
  },
  'react-composites': {
    title: 'Composites (React)', preview: '/design-system/react-composites.html', defaultState: 'dialogs',
    groups: [['Composites', [['dialogs', 'Dialog shells and status headers'], ['progress', 'Progress dialog states'], ['fields', 'Setting fields'], ['drawn', 'Setting fields on a drawn page'], ['menus', 'Menus, popover and search'], ['empty', 'Empty states'], ['names', 'Name editor']]]],
  },
  'react-settings': {
    title: 'Runtime and Application cards (React)', preview: '/design-system/react-settings.html', defaultState: 'full',
    groups: [['Cards', [['full', 'All sections'], ['compact', 'Compact tabs'], ['attention', 'Tab needing attention'], ['minimal', 'Fewest sections']]]],
  },
  'react-workflow': {
    title: 'Workflow card (React)', preview: '/design-system/react-workflow.html', defaultState: 'run',
    groups: [['Workflow card', [['run', 'Run'], ['build', 'Build'], ['build-error', 'Build with a field error'], ['publish', 'Publish'], ['publish-warning', 'Publish with a warning'], ['locked-run', 'Locked by a running app'], ['locked-rebuild', 'Locked until rebuild'], ['manifest-errors', 'Manifest with errors']]]],
  },
};
const query = new URLSearchParams(location.search), picker = document.querySelector('#case');
const origin = panelOrigin(query.get('xrbuildPanel')) ?? location.origin;
window.addEventListener('message', async event => {
  const frame = document.querySelector('#preview'), port = event.ports[0];
  if (event.origin !== location.origin || event.source !== frame.contentWindow || !port
    || document.body.dataset.case !== 'prerequisite-setup' || event.data?.type !== DESIGN_SETUP_HELP
    || Object.keys(event.data).length !== 1) return;
  try { await openPanelSetupHelp('design:prerequisite-setup'); port.postMessage({ opened: true }); }
  catch { port.postMessage({ opened: false }); }
  finally { port.close(); }
});
const designLink = {id: 'design-system', label: 'Design', url: new URL('/design', origin).href};
// A standalone preview returns to the real panel for maintenance; never issue cross-origin mutations.
document.querySelector('#panel-menu').addEventListener('click', event => {
  const action = event.target.closest('[data-navigation]')?.dataset.navigation;
  if (origin !== location.origin && ['restart', 'rebuild', 'rebuild-all', 'update'].includes(action)) event.stopImmediatePropagation();
}, {capture:true});
const designTools = (tools=[]) => [...tools.filter(tool => tool.id !== 'design-system'), designLink];
const navigation = mountToolNavigation(document.querySelector('#panel-menu-button'), document.querySelector('#panel-menu'), {
  origin, current: 'design-system', discover: false, tools: designTools(),
});
// Discovery is read-only; explicit shell menu actions use real shared maintenance handlers.
// Case documents keep connect-src 'none' and mock every API operation.
void fetch('/api/navigation', {cache:'no-store'}).then(async response => {
  if (!response.ok) return;
  const data = await response.json();
  if (Array.isArray(data.tools)) navigation.setTools(designTools(data.tools));
}).catch(() => { /* Keep basic app navigation available if discovery is unavailable. */ });
const identity = () => setPageIdentity('Design', '🎨', getComputedStyle(document.documentElement).getPropertyValue('--xrb-glyph-filter').trim());
identity();window.addEventListener('xrb-theme-change', identity);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', identity);
picker.replaceChildren(...Object.entries(cases).map(([id, entry]) => {
  const option = document.createElement('option');option.value = id;option.textContent = entry.title;return option;
}));
picker.value = Object.hasOwn(cases, query.get('case')) ? query.get('case') : query.has('state') ? 'install-dependencies' : 'main';
let selected = query.get('state') === 'manual' ? 'libraries-ready' : query.get('state') ?? cases[picker.value].defaultState;
let catalog, catalogWork, renderSequence = 0;
async function mainCatalog() {
  if (catalog) return catalog;
  return catalogWork ??= (async () => {
    const response = await fetch(cases.main.preview);
    if (!response.ok) throw new Error('The component catalog is unavailable.');
    const parsed = new DOMParser().parseFromString(await response.text(), 'text/html');
    const root = document.querySelector('#design-main');
    root.replaceChildren(...[...parsed.body.children].map(element => document.importNode(element, true)));
    catalog = mountComponentCatalog(root);root.dataset.fixtureReady = 'true';return catalog;
  })();
}
async function render() {
  return pageLoading.track(async () => {
  const sequence = ++renderSequence;
  const entry = cases[picker.value], nav = document.querySelector('#states'), frame = document.querySelector('#preview');
  document.body.dataset.case = picker.value;
  const available = entry.groups.flatMap(([, states]) => states.map(([id]) => id));
  if (!available.includes(selected)) selected = entry.defaultState;
  renderSidebar(nav, {
    heading: picker.value === 'main' ? 'Components' : 'Scenarios',
    sections: entry.groups.map(([title, states]) => ({
      heading: entry.groups.length > 1 ? title : null,
      items: states.map(([id, label]) => ({label, 'data-state': id, 'aria-pressed': id === selected, onClick: () => {selected = id;render();}})),
    })),
  });
  const values = new URLSearchParams({case: picker.value, state: selected});
  if (origin !== location.origin) values.set('xrbuildPanel', origin);
  const localFixture = picker.value === 'prerequisite-setup' ? location.hash : '';
  history.replaceState(null, '', `${location.pathname}?${values}${localFixture}`);
  const main = picker.value === 'main';
  document.querySelector('#design-main').hidden = !main;
  frame.parentElement.hidden = main;
  if (main) {
    frame.removeAttribute('src');
    try {const view = await mainCatalog();if (sequence === renderSequence) view.select(selected);}
    catch (error) {document.querySelector('#design-main').textContent = error.message;catalogWork = null;}
  } else {
    catalog?.hide();
    frame.title = `${entry.title} preview`;
    const previewUrl = `${entry.preview}?${values}${localFixture}`;
    if (frame.getAttribute('src') === previewUrl && frame.contentDocument?.documentElement.dataset.fixtureReady === 'true') return;
    await new Promise(resolve=>{frame.addEventListener('load',resolve,{once:true});frame.src = previewUrl;});
  }
  });
}
picker.addEventListener('change', () => {selected = cases[picker.value].defaultState;render();});
initializeComponentDocument(document);await render();void pageLoading.finish();
