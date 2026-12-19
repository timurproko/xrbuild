import {sidebarAdd, sidebarEmpty, sidebarItem, sidebarList, sidebarSection} from '/sidebar-list.js';
import {enhanceSelects, enhanceHelpText, installDropdowns, installNumberSteppers, installRanges, installTabs, installTooltips, installIcons, openFloating, setRevealed} from '/design-system.js';
import {menuKeyboard} from '/navigation.js';
import {mountPresetMenu} from '/preset-menu.js';
import {copyWithStatus} from '/job-log.js';
const documents = new WeakMap();
export function initializeComponentDocument(doc = document) {
  if (documents.has(doc)) return;
  documents.set(doc, true);
  enhanceSelects(doc);installDropdowns(doc);installNumberSteppers(doc);installRanges(doc);installTabs(doc);installTooltips(doc);installIcons(doc);enhanceHelpText(doc);
}

/** The same component examples mount inline in Main or in the standalone isolated document. */
export function mountComponentCatalog(root) {
  const doc = root.ownerDocument, win = doc.defaultView, events = new AbortController(), signal = events.signal;
  initializeComponentDocument(doc);
  const query = selector => root.querySelector(selector), all = selector => root.querySelectorAll(selector);
  const on = (element, type, callback) => element.addEventListener(type, callback, {signal});
  let demoPresets=[{id:'default',name:'Default'},{id:'example',name:'Example'}],demoSelected='default',demoNext=1;
  const presetDemo=mountPresetMenu(query('#example-preset-menu'),{protectedId:'default',load:async()=>({presets:demoPresets,selected:demoSelected}),mutate:async(operation,args)=>{
    if(operation==='reorder'){const [moved]=demoPresets.splice(demoPresets.findIndex(p=>p.id===args.id),1);demoPresets.splice(args.index,0,moved);}
    else if(operation==='select')demoSelected=args.id;
    else if(operation==='rename')demoPresets=demoPresets.map(p=>p.id===args.id?{...p,name:args.name}:p);
    else if(operation==='delete'){demoPresets=demoPresets.filter(p=>p.id!==args.id);if(demoSelected===args.id)demoSelected='default';}
    else {demoSelected=`example-${demoNext++}`;demoPresets=[...demoPresets,{id:demoSelected,name:args.name}];}
    return {presets:demoPresets,selected:demoSelected};
  },reset:async()=>{demoPresets=[{id:'default',name:'Default'},{id:'example',name:'Example'}];demoSelected='default';}});
  signal.addEventListener('abort',()=>presetDemo.dispose(),{once:true});
  const icons = ['folder','settings','transform','eye','hand','terminal','presets','rewind','open','play','pause','stop','search','close','code','copy','trash','camera','reset','fullscreen','exit-fullscreen','sidebar','sidebar-open','check-circle','error-circle','power'];
  for (const name of icons) {
    const button = doc.createElement('button');button.type = 'button';button.className = 'xrb-icon-button';button.dataset.appIcon = name;button.setAttribute('aria-label', name);query('#icon-samples').append(button);
  }
  for (const name of ['none','blue','green','amber','red','purple','teal','grey']) {
    const button = doc.createElement('button');button.type = 'button';button.className = 'xrb-swatch';button.dataset.swatch = name;button.setAttribute('aria-label', name);button.setAttribute('aria-pressed', String(name === 'blue'));query('#example-swatches').append(button);
  }
  for (const group of all('.xrb-segmented,.xrb-swatch-group,.xrb-choice-list')) on(group, 'click', event => {
    const button = event.target.closest('button');if (!button || button.disabled) return;
    group.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  });
  for (const button of all('.xrb-filter-chip')) on(button, 'click', () => button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true')));

  const sidebarDemo = query('#sidebar-list-demo'), addedItems = [];
  let selectedItem = 'Sketch';
  const listItem = label => sidebarItem(label, {'data-example-item': label, 'aria-pressed': label === selectedItem});
  const renderSidebar = () => {
    sidebarDemo.innerHTML = `<h2 class="xrb-workspace-sidebar-heading xrb-section-label">Sidebar list</h2>` + sidebarList(
      sidebarSection(['Sketch', 'Viewer'].map(listItem).join(''), {heading: 'Examples'}) +
      sidebarSection(addedItems.length ? addedItems.map(listItem).join('') : sidebarEmpty('No new items yet.'), {heading: 'New items'}) +
      sidebarAdd('+ Add example', {'data-example-add': ''}));
  };
  on(sidebarDemo, 'click', event => {
    const item = event.target.closest('[data-example-item]');
    if (item) {
      selectedItem = item.dataset.exampleItem;
      sidebarDemo.querySelectorAll('[data-example-item]').forEach(button => button.setAttribute('aria-pressed', String(button === item)));
    } else if (event.target.closest('[data-example-add]')) {
      selectedItem = `Example ${addedItems.length + 1}`;
      addedItems.push(selectedItem);
      renderSidebar();
      sidebarDemo.querySelector('[aria-pressed="true"]').focus();
    }
  });
  renderSidebar();

  for (const tabs of all('[role=tablist]')) {
    const items = [...tabs.querySelectorAll('[role=tab]')];
    const select = selected => {
      if (!items.includes(selected) || selected.disabled) return;
      const panel = doc.getElementById(selected.getAttribute('aria-controls'));
      items.forEach(tab => { tab.setAttribute('aria-selected', String(tab === selected));tab.tabIndex = tab === selected ? 0 : -1;const target=doc.getElementById(tab.getAttribute('aria-controls'));if(target)target.hidden=target!==panel; });
      if(panel){panel.hidden=false;panel.setAttribute('aria-labelledby',selected.id);if(panel.id==='example-panel')panel.textContent=selected.id==='example-tab-one'?'Overview panel':'Details panel';}
    };
    on(tabs, 'click', event => select(event.target.closest('[role=tab]')));
    on(tabs, 'keydown', event => {
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      const enabled=items.filter(tab=>!tab.disabled&&!tab.hidden),index=enabled.indexOf(doc.activeElement);if(index<0)return;
      event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?enabled.length-1:(index+(event.key==='ArrowRight'?1:-1)+enabled.length)%enabled.length;
      select(enabled[next]);enabled[next].focus();
    });
  }
  const menu = query('#example-menu'), menuButton = query('#example-menu-button');
  const closeMenu = () => {menu.hidden = true;menuButton.setAttribute('aria-expanded', 'false');};
  on(menuButton, 'click', () => {if (!menu.hidden) return closeMenu();openFloating(menu, {anchor:menuButton});menuButton.setAttribute('aria-expanded', 'true');});
  on(menu, 'keydown', event => menuKeyboard(event, menu, () => {closeMenu();menuButton.focus();}));
  on(menu, 'click', () => {closeMenu();menuButton.focus();});
  on(doc, 'click', event => {if (!menu.contains(event.target) && !menuButton.contains(event.target)) closeMenu();});
  on(query('#example-reveal'), 'click', event => {const button = event.currentTarget, visible = button.getAttribute('aria-expanded') !== 'true';button.setAttribute('aria-expanded', String(visible));setRevealed(query('#example-reveal-content'), visible);});
  on(query('#example-copy'), 'click', () => copyWithStatus(query('#example-copy'), async () => query('#example-output').textContent));
  return {
    select(section) {root.dataset.state = section;if (section === 'all') win.scrollTo(0, 0);else query(`#${CSS.escape(section)}`)?.scrollIntoView();},
    hide() {closeMenu();},
    dispose() {events.abort();},
  };
}
if (typeof document !== 'undefined' && document.querySelector('.component-catalog')) {
  // Standalone fixture retains its strict CSP and request mock. Inline Main does not override shell networking.
  window.fetch = async () => {throw new TypeError('Component examples have no API operations.');};
  const catalog = mountComponentCatalog(document.body);catalog.select(new URLSearchParams(location.search).get('state') || 'all');
  document.documentElement.dataset.fixtureReady = 'true';
}
