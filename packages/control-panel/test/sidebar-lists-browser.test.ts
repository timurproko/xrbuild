import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('left list sidebars share Apps geometry without sharing selection or search state', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'sidebar-lists' }), repo = path.join(workspace, 'core');
  const write = async (root: string, file: string, value: object) => {
    const out = path.join(root, file);
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, JSON.stringify(value));
  };
  for (const [group, id, name] of [['apps', 'alpha', 'Alpha'], ['apps', 'beta', 'Beta'], ['tools', 'shape', 'Shape'], ['archive', 'old', 'Old sample']]) {
    await write(workspace, `projects/${group}/${id}/app.json`, { name, kind: 'app', entry: 'dist' });
  }
  await fs.mkdir(path.join(workspace, 'projects/vacant'));
  await write(workspace, 'xrb-panel.json', { sections: [
    { name: 'apps', items: ['alpha', 'beta'] }, { name: 'tools', items: ['shape'] }, { name: 'vacant', items: [] },
  ] });
  for (const [root, id, title] of [[path.join(repo, 'embedded'), 'preview', 'Preview'], [path.join(repo, 'embedded'), 'tester', 'Tester'], [workspace, 'tracker', 'Tracker']]) {
    await write(root, `plugins/${id}/xrb-plugin.json`, { title, type: 'input', version: '0.1.0', settings: [{ key: 'active', label: 'Active', type: 'boolean', default: false }] });
  }
  const port = await freePort(), panel = createServer({ repo, workspace, port, developerMode: true });
  onTeardown(t, () => panel.close());
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const until = async (condition: string) => {
      for (let n = 0; n < 100; n++) { if (await evaluate(condition)) return; await sleep(30); }
      assert.fail(condition);
    };
    const measure = (selector: string) => evaluate(`(() => {
      const nav = document.querySelector('${selector}'), list = nav.querySelector(':scope > .ds-sidebar-list');
      const box = e => e.getBoundingClientRect(), round = Math.round;
      const shell = box(nav), style = getComputedStyle(nav), border = edge => parseFloat(style['border'+edge+'Width']);
      const sections = [...list.querySelectorAll('.ds-sidebar-list-section')];
      const [a, b] = sections, label = a?.querySelector('.ds-sidebar-list-label'), text = label?.firstElementChild;
      const items = [...(a ?? list).querySelectorAll('.ds-sidebar-list-item')], [first, second] = items;
      const footer = nav.querySelector('.ds-add-action'), last = footer ?? list.lastElementChild;
      const start = list.previousElementSibling ? box(list.previousElementSibling).bottom : shell.top + border('Top');
      return { top: round(box(list.firstElementChild).top-start), bottom: round(shell.bottom-border('Bottom')-box(last).bottom),
        left: round(box(first).left-shell.left-border('Left')), right: round(shell.right-border('Right')-box(first).right),
        labelInset: text ? round(box(text).left-box(first).left) : null,
        labelGap: label ? round(box(first).top-box(text).bottom) : null,
        itemGap: second ? round(box(second).top-box(first).bottom) : null,
        groupGap: b ? round(box(b).top-box(a).bottom) : null,
        addGap: footer ? round(box(footer).top-box(list.lastElementChild).bottom) : null,
        emptyWidth: a ? round(box(list.querySelector('.ds-sidebar-list-empty') ?? first).width-box(first).width) : 0 };
    })()`);
    const checkListTrack = async (selector: string) => {
      const nav = `document.querySelector('${selector}')`;
      const header = `${nav}.querySelector('.nav-tabs, .ds-workspace-sidebar-heading')`;
      const list = `${nav}.querySelector('.ds-sidebar-list')`;
      const top = await evaluate(`${header}.getBoundingClientRect().top`);
      await until(`(() => {
        const list = ${list}, bar = document.querySelector('.ds-scrollbar-y[aria-controls="' + list.id + '"]:not([hidden])');
        return !!bar && Math.abs(bar.getBoundingClientRect().top - list.getBoundingClientRect().top) < 1
          && bar.getBoundingClientRect().top >= ${header}.getBoundingClientRect().bottom;
      })()`);
      await evaluate(`${list}.scrollTop = 25`);
      assert.equal(await evaluate(`${list}.scrollTop`), 25);
      assert.equal(await evaluate(`${header}.getBoundingClientRect().top`), top, 'only the list scrolls');
      await evaluate(`${list}.scrollTop = 0`);
    };
    // labelInset 0: section headings start at the cards' left edge, as the Hands sidebar's group headings do (owner's request).
    const grouped = { top: 18, bottom: 18, left: 18, right: 18, labelInset: 0, labelGap: 8, itemGap: 8, groupGap: 24, addGap: null, emptyWidth: 0 };
    await navigate(panel.url, `!!document.querySelector('#new-project')`);
    assert.deepEqual(await measure('#projects'), { ...grouped, addGap: 16 });
    assert.deepEqual(await evaluate(`(() => { const tabs = document.querySelector('#projects [data-ds-tabs-id="project-inventory"]'); return { role: tabs?.getAttribute('role'), compact: tabs?.classList.contains('ds-tabs-compact'), tabs: [...tabs.querySelectorAll('[role="tab"]')].map(tab => [tab.getAttribute('data-view'), !!tab.querySelector('.ds-tab-count')]) }; })()`), { role: 'tablist', compact: true, tabs: [['projects', true], ['archive', true]] });
    const projectRow = `document.querySelector('#projects [data-id="beta"]')`;
    assert.equal(await evaluate(`${projectRow}.matches('.ds-sidebar-list-item--details.proj')`), true, 'project cards retain their detailed sidebar contract');
    assert.equal(await evaluate(`${projectRow}.draggable`), true, 'active projects are draggable');
    assert.equal(await evaluate(`${projectRow}.classList.contains('ds-focus-inset')`), true, 'project cards receive the shared focus style');
    // A heading with no inset makes the rename field grow left of the cards; it must stay inside the list's scrollport.
    const section = `document.querySelector('#projects .sec[data-sec="0"]')`, field = `${section}.querySelector('[data-name-input]')`;
    const headingLeft = await evaluate(`${section}.querySelector('.ds-sidebar-list-label-text').getBoundingClientRect().left`);
    await evaluate(`${section}.querySelector('.sec-head').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await until(`!!${field}`);
    assert.deepEqual(await evaluate(`(() => {
      const input = ${field}, style = getComputedStyle(input), box = input.getBoundingClientRect();
      const port = document.querySelector('#projects .ds-sidebar-list').getBoundingClientRect();
      return { textShift: Math.round(box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft) - ${headingLeft}),
        insideList: box.left >= port.left && box.right <= port.right };
    })()`), { textShift: 0, insideList: true }, 'renaming keeps the name where the heading drew it');
    await evaluate(`${field}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await until(`!${field}`);
    await evaluate(`document.querySelector('[data-view="archive"]').click()`);
    await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    await until(`(() => {
      const nav = document.querySelector('#projects'), row = nav.querySelector('.proj');
      const style = getComputedStyle(nav);
      return !nav.hasAttribute('data-ds-height-animating') && row?.textContent.includes('Old sample')
        && Math.round(nav.getBoundingClientRect().bottom - row.getBoundingClientRect().bottom - parseFloat(style.borderBottomWidth)) === parseFloat(style.getPropertyValue('--card-inline'));
    })()`);
    assert.deepEqual(await measure('#projects'), { ...grouped, labelInset: null, labelGap: null, itemGap: null, groupGap: null });
    assert.equal(await evaluate(`!!document.querySelector('#projects .ds-add-action')`), false, 'Archive does not gain a creation action');
    await until(`document.body.hasAttribute('data-panel-loaded')`);
    const searchPoint = await evaluate(`(() => {
      const { x, y, width, height } = document.querySelector('#search-open').getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...searchPoint });
    await until(`(() => {
      const button = document.querySelector('#search-open:hover');
      return (button?.getAttribute('aria-describedby') ?? '').split(' ').some(id => {
        const tip = document.getElementById(id);
        return tip?.matches('[role="tooltip"]:popover-open') && tip.textContent === 'Search projects';
      });
    })()`);
    await evaluate(`document.querySelector('#search-open').click()`);
    const search = (value: string) => evaluate(`{const input=document.querySelector('.ds-search-input');input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));}`);
    await search('no such project');
    assert.equal(await evaluate(`document.querySelector('#projects .ds-sidebar-list-empty').textContent`), 'Nothing matches.');
    // Intent (captain): "when i search highlight archived with grey label not yellow". An archived hit's badge, and the
    // archived tag on its card, are grey labels: the neutral badge's grey text on a pill whose shape shows against what
    // lies under it, selected or not; amber stays for states that need attention.
    const tone = (badge: string) => evaluate(`(() => { const b = ${badge}, ink = e => getComputedStyle(e).color, fill = e => getComputedStyle(e).backgroundColor;
      const chip = tone => { const c = document.createElement('span'); c.className = 'state ' + tone; b.after(c); const drawn = ink(c); c.remove(); return drawn; };
      let under = b.parentElement; while (['rgba(0, 0, 0, 0)', 'transparent'].includes(fill(under))) under = under.parentElement;
      return [b.textContent, ink(b) === chip('neutral'), ink(b) === chip('busy'), fill(b) !== fill(under)]; })()`);
    await search('old');
    await until(`!!document.querySelector('#projects .pill .state')`);
    assert.deepEqual(await tone(`document.querySelector('#projects .pill .state')`), ['Archived', true, false, true], 'an archived hit is marked with a grey label');
    await evaluate(`document.querySelector('.ds-search-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));`);
    await until(`!!document.querySelector('.hero-tag .state')`);
    assert.deepEqual(await tone(`document.querySelector('#projects .pill .state')`), ['Archived', true, false, true], 'the label keeps its shape on the selected row');
    assert.deepEqual(await tone(`document.querySelector('.hero-tag .state')`), ['Archived', true, false, true], 'its card marks it archived with the same grey label');
    await search('beta');
    assert.equal(await evaluate(`${projectRow}.draggable`), false, 'search results are not draggable');
    await evaluate(`document.querySelector('.ds-search-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));`);
    assert.equal(await evaluate(`${projectRow}.getAttribute('aria-current')`), 'true');
    await evaluate(`document.querySelector('.ds-search-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));`);
    assert.equal(await evaluate(`document.querySelector('[data-view="projects"]').getAttribute('aria-selected')`), 'true');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 420, deviceScaleFactor: 1, mobile: false });
    const list = `document.querySelector('#projects .ds-sidebar-list')`;
    await until(`${list}.scrollHeight > ${list}.clientHeight`);
    const footer = () => evaluate(`(() => {
      const button = document.querySelector('#new-project'), card = button.closest('#projects');
      const {x, y, width, height, bottom} = button.getBoundingClientRect();
      const style = getComputedStyle(card);
      return { y, inset: Math.round(card.getBoundingClientRect().bottom - bottom - parseFloat(style.borderBottomWidth)),
        visible: document.elementFromPoint(x + width / 2, y + height / 2) === button };
    })()`);
    await checkListTrack('#projects');
    const top = await footer();
    assert.equal(top.visible, true, 'New project is visible before scrolling');
    assert.equal(top.inset, 18);
    const fade = `parseFloat(getComputedStyle(${list}).getPropertyValue('--ds-fade-bottom'))`;
    await until(`${fade} > 0`);
    await until(`(() => {
      const list = ${list}, bar = document.querySelector('.ds-scrollbar-y[aria-controls="' + list.id + '"]:not([hidden])');
      return !!bar && bar.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom;
    })()`);
    assert.equal(await evaluate(`{const list=${list};list.scrollTop=25;const label=list.querySelector('h2');list.scrollTop===25&&label.getBoundingClientRect().top===list.getBoundingClientRect().top}`), true, 'the bounded list scrolls and pins the section heading');
    const last = `[...${list}.querySelectorAll('.proj')].at(-1)`;
    const lastVisible = `(() => {
      const port = ${list}.getBoundingClientRect(), project = ${last}, row = project.getBoundingClientRect();
      const x = row.left + row.width / 2;
      return row.top >= port.top && row.bottom <= port.bottom + 1 && row.bottom <= document.querySelector('#new-project').getBoundingClientRect().top
        && [row.top + 2, row.bottom - 2].every(y => document.elementFromPoint(x, y)?.closest('.proj') === project);
    })()`;
    await evaluate(`${list}.scrollTop = ${list}.scrollHeight`);
    await until(`${fade} === 0`);
    assert.deepEqual(await footer(), top, 'New project stays pinned after scrolling');
    await evaluate(`${last}.scrollIntoView({ block: 'end' })`);
    assert.equal(await evaluate(lastVisible), true, 'the final project can scroll fully above the footer');
    await evaluate(`${last}.focus()`);
    const tab = async (modifiers = 0) => {
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers });
    };
    await tab();
    // The sidebar add-action contract keeps a solid border and a shared keyboard-focus ring.
    assert.deepEqual(await evaluate(`(() => {
      const button = document.activeElement, style = getComputedStyle(button);
      return { id: button.id, focusVisible: button.matches(':focus-visible'),
        border: style.borderTopStyle, outline: style.outlineStyle, outlineWidth: style.outlineWidth };
    })()`), { id: 'new-project', focusVisible: true, border: 'solid', outline: 'solid', outlineWidth: '2px' });
    await tab(8);
    assert.equal(await evaluate(`document.activeElement.dataset.id`), 'shape');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 300, deviceScaleFactor: 1, mobile: false });
    await until(`!!document.querySelector('#projects .nav-list > #new-project')`);
    await evaluate(`${last}.scrollIntoView({ block: 'end' })`);
    assert.equal(await evaluate(lastVisible), true, 'the final project fits at a 300px viewport height');
    await evaluate(`document.querySelector('#new-project').scrollIntoView({ block: 'nearest' })`);
    assert.equal((await footer()).visible, true, 'page scrolling can reveal New project on a short viewport');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${panel.url}plugins/`, `document.querySelectorAll('#plugin-nav [data-plugin]').length===3`);
    assert.equal(await evaluate(`document.querySelector('#plugin-details').hidden`), false);
    assert.deepEqual(await measure('#plugin-nav'), grouped);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 360, deviceScaleFactor: 1, mobile: false });
    await checkListTrack('#plugin-nav');
    // A taller filter area between the title and list must not extend the track into the fixed rows.
    await evaluate(`document.querySelector('#plugin-nav .ds-workspace-sidebar-heading').style.marginBottom = '36px'`);
    await checkListTrack('#plugin-nav');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate(`document.querySelector('#plugin-nav [data-plugin="bundled:tester"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#plugin-nav [aria-current="true"]').dataset.plugin`), 'bundled:tester');
    await navigate(`${panel.url}settings/`, `!!document.querySelector('#settings-nav [data-settings-filter="all"]')`);
    assert.deepEqual(await measure('#settings-nav'), grouped);
    await evaluate(`document.querySelector('#settings-nav [data-settings-filter="bundled:tester"]').click()`);
    assert.equal(await evaluate(`new URLSearchParams(location.search).get('module')`), 'bundled:tester');
    // The library's sidebar is the compact variant: the same outer padding, plain rows closer together.
    await navigate(`${panel.url}design`, `!!document.querySelector('#design-nav [data-page="colors"]') && !!document.querySelector('#design-nav .ds-sidebar-list-label')`);
    const compact = await measure('#design-nav') as Record<string, unknown>;
    // The library list scrolls inside its card, so its last row sits past the card's bottom edge and `bottom` is not comparable.
    for (const key of ['top', 'right', 'emptyWidth']) assert.equal(compact[key], (grouped as Record<string, unknown>)[key], key);
    assert.ok((compact.itemGap as number) < grouped.itemGap, 'compact rows sit closer together than the item cards');
    // Asked later by the owner: a compact row's name starts at its group heading's left edge, with no indentation; the
    // heading's own text style alone sets it apart. Both start where the other sidebars' cards do.
    assert.deepEqual(await evaluate(`(() => {
      const nav = document.querySelector('#design-nav'), section = nav.querySelector('.ds-sidebar-list-section');
      const edge = nav.getBoundingClientRect().left + parseFloat(getComputedStyle(nav).borderLeftWidth);
      const textLeft = element => { const range = document.createRange(); range.selectNodeContents(element); return Math.round(range.getBoundingClientRect().left - edge); };
      return { heading: textLeft(section.querySelector('.ds-sidebar-list-label-text')), names: [...new Set([...section.querySelectorAll('.ds-sidebar-list-item')].map(textLeft))] };
    })()`), { heading: grouped.left, names: [grouped.left] });
    await evaluate(`document.querySelector('#design-nav [data-page="radius"]').click()`);
    await until(`document.querySelector('#design-nav [data-page="radius"]').getAttribute('aria-current')==='true' && new URLSearchParams(location.search).get('page')==='radius'`);
  });
});

test('sorting an empty Plugins sidebar keeps the empty message and hides details', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'empty-plugins' });
  const port = await freePort(), panel = createServer({ repo: path.join(workspace, 'core'), workspace, port });
  onTeardown(t, () => panel.close());
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  await withBrowser(async ({ navigate, evaluate }) => {
    const list = `document.querySelector('#plugin-nav .nav-list')`;
    await navigate(`${panel.url}plugins/`, `!!${list}`);
    const inventory = () => evaluate(`[${list}.textContent.trim(), document.querySelector('#plugin-details').hidden]`);
    assert.deepEqual(await inventory(), ['No plugins installed yet.', true]);
    await evaluate(`document.querySelector('#plugin-sort').click(); document.querySelector('#plugin-sort-menu [data-sort="name"]').click()`);
    assert.deepEqual(await inventory(), ['No plugins installed yet.', true]);
  });
});

test('a wrapped project stays reachable and the Apps footer resizes without a global ResizeObserver error', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'wrapped-sidebar' });
  const ids = Array.from({ length: 14 }, (_, i) => `sample-${i + 1}`);
  for (const id of ids) {
    const dir = path.join(workspace, 'projects', 'apps', id);
    await fs.mkdir(dir, { recursive: true });
    const name = id === ids.at(-2) ? 'Collaborative Review Prototype for the Immersive Research Lab' : id;
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name, kind: 'app', entry: 'dist' }));
  }
  await fs.writeFile(path.join(workspace, 'xrb-panel.json'), JSON.stringify({ sections: [{ name: 'Apps', items: ids }] }));
  const port = await freePort(), panel = createServer({ repo: path.join(workspace, 'core'), workspace, port });
  onTeardown(t, () => panel.close());
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const resize = (height: number) => send('Emulation.setDeviceMetricsOverride', { width: 1280, height, deviceScaleFactor: 1, mobile: false });
    const wait = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(30); }
      assert.fail(condition);
    };
    await resize(330);
    await navigate(panel.url, `!!document.querySelector('#projects .nav-list > #new-project')`);
    const result = await evaluate(`(() => {
      const list = document.querySelector('#projects .nav-list');
      const wrapped = list.querySelector('[data-id="${ids.at(-2)}"]');
      wrapped.scrollIntoView({ block: 'end' });
      const row = wrapped.getBoundingClientRect(), port = list.getBoundingClientRect(), x = row.left + row.width / 2;
      return { extraHeight: row.height - list.querySelector('.proj').getBoundingClientRect().height,
        visible: row.top >= port.top && row.bottom <= port.bottom + 1 && [row.top + 2, row.bottom - 2].every(y => document.elementFromPoint(x, y)?.closest('.proj') === wrapped),
        addIsLast: list.lastElementChild.id === 'new-project' };
    })()`);
    assert.ok(result.extraHeight > 30, 'the regression uses an actual wrapped row');
    assert.equal(result.visible, true, 'both edges of the wrapped row are below the sticky heading and visible');
    assert.equal(result.addIsLast, true);
    // The reported Chrome error is delivered on window, not necessarily through the page console.
    await evaluate(`{
      window.sidebarResizeErrors = [];
      window.addEventListener('error', event => {
        if (event.message.startsWith('ResizeObserver loop ')) window.sidebarResizeErrors.push(event.message);
      });
      document.querySelector('#new-project').focus();
    }`);
    await resize(650);
    await wait(`!!document.querySelector('#projects > .ds-sidebar-list-footer > #new-project')`);
    assert.equal(await evaluate(`document.activeElement.id`), 'new-project', 'repinning keeps focus on the same button');
    await evaluate(`scrollTo(0, 0); document.querySelector('#projects .nav-list').scrollTop = 0`);
    await resize(240);
    await wait(`(() => {
      const button = document.querySelector('#projects .nav-list > #new-project');
      if (!button) return false;
      const {x, y, width, height} = button.getBoundingClientRect();
      return document.activeElement === button && document.elementFromPoint(x + width / 2, y + height / 2) === button;
    })()`);
    assert.deepEqual(await evaluate(`(() => {
      const card = document.querySelector('#projects'), list = card.querySelector('.nav-list');
      const last = list.querySelector('[data-id="${ids.at(-1)}"]');
      last.scrollIntoView({ block: 'end' });
      const {top, bottom, left, width} = last.getBoundingClientRect(), x = left + width / 2;
      return { cap: getComputedStyle(card).maxHeight, listScroll: list.scrollTop, pageScrolled: scrollY > 0,
        rowVisible: [top + 2, bottom - 2].every(y => document.elementFromPoint(x, y)?.closest('.proj') === last) };
    })()`), { cap: 'none', listScroll: 0, pageScrolled: true, rowVisible: true }, 'a very short viewport scrolls the page, not a capped sidebar, and reveals both edges of the last row');
    const resizeErrors = await evaluate(`new Promise(resolve => requestAnimationFrame(() =>
      requestAnimationFrame(() => resolve(window.sidebarResizeErrors))))`);
    assert.deepEqual(resizeErrors, [], 'changing between pinned and inline never reports an undelivered ResizeObserver notification');
  });
});

test('New project keeps its panel spacing as Recordings opens, clips the project list, and closes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { fixture } = await import('./recordings-fixture.ts');
  const { panel, workspace } = await fixture(t, { photos: ['Sample capture'] });
  for (let i = 1; i <= 22; i++) {
    const dir = path.join(workspace, 'projects', 'unsorted', `sample-${i}`);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: `Sample ${i}`, kind: 'app', entry: 'dist' }));
  }
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 2088, deviceScaleFactor: 1, mobile: false });
    const toggle = `document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`;
    await navigate(panel.url, `!!${toggle} && document.querySelectorAll('#projects .proj').length >= 23`);
    const read = () => evaluate(`(async () => {
      await document.fonts.ready;
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      const button = document.querySelector('#new-project'), card = button.closest('#projects'), list = card.querySelector('.nav-list');
      const box = e => e.getBoundingClientRect(), style = getComputedStyle(card);
      return { above: Math.round(box(button).top - box(list).bottom), below: Math.round(box(card).bottom - box(button).bottom - parseFloat(style.borderBottomWidth)),
        bottom: box(card).bottom, button: box(button).bottom, scrolls: list.scrollHeight > list.clientHeight,
        spacing: [parseFloat(style.getPropertyValue('--ds-card-gap')), parseFloat(style.getPropertyValue('--card-inline'))] };
    })()`);
    const closed = await read();
    assert.equal(closed.scrolls, false, 'the whole list fits before opening the drawer');
    await evaluate(`${toggle}.click()`);
    const open = await read();
    assert.equal(open.scrolls, true, 'opening the drawer shortens the app list');
    for (const seen of [closed, open]) assert.deepEqual([seen.above, seen.below], seen.spacing);
    assert.ok(Math.abs((open.button - closed.button) - (open.bottom - closed.bottom)) < 0.5, 'the button moves only with the card edge');
    await evaluate(`${toggle}.click()`);
    assert.deepEqual(await read(), closed, 'closing the drawer restores the original position and spacing');
  });
});
