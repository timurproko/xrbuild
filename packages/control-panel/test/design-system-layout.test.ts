// Intent: the layout part of the design-system refactor (Tabs, Card, Collapsible, Item and the layout components replace the
// panel's copies) keeps the markup the panel's styles, scripts and tests read: ids, classes and data attributes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { bundleUi } from './helpers/render-ui.ts';

const render = (jsx: string, imports: string) => bundleUi<() => string>(`import { renderToStaticMarkup } from 'react-dom/server';
  import { ${imports} } from './design-system/components/index.ts';
  export default () => renderToStaticMarkup(${jsx});`).then(draw => draw());

test('a tab strip draws counts, status dots and icons with the attributes the tab enhancement and the page read', async () => {
  const html = await render(`<Tabs label="Projects" stripId="project-inventory" className="nav-tabs" selected="archive" tabs={[
      { key: 'projects', label: 'Active', count: 4, props: { 'data-view': 'projects' } },
      { key: 'archive', label: 'Archive', count: 0, props: { 'data-view': 'archive' } },
      { key: 'setup', label: 'Setup', icon: 'settings', dot: 'warning', dotLabel: 'Needs attention' },
    ]}><span className="spacer" /></Tabs>`, 'Tabs');
  assert.match(html, /^<div class="xrb-tabs nav-tabs" role="tablist" aria-label="Projects" data-xrb-tabs-id="project-inventory" data-react-enhance="" data-xrb-keep-hidden-order="">/);
  assert.match(html, /<button type="button" class="xrb-tab" data-tab="projects" role="tab" aria-selected="false" tabindex="-1" data-view="projects">Active <span class="xrb-tab-count">4<\/span><\/button>/);
  assert.match(html, /data-tab="archive" role="tab" aria-selected="true" tabindex="0" data-view="archive">Archive <span class="xrb-tab-count">0<\/span>/);
  assert.match(html, /aria-label="Setup" data-dot="warning" aria-description="Needs attention"><span class="xrb-tab-icon"><svg .*<\/svg><\/span><span class="xrb-tab-label">Setup<\/span><\/button>/);
  assert.match(html, /<span class="spacer"><\/span><\/div>$/, 'what follows the tabs stays inside the strip');
});

test('a console tab strip keeps its own strip and tab classes, ids and saved-order attributes', async () => {
  const html = await render(`<Tabs label="Console" stripClass="xrb-console-tabs" order={{ id: 'console', shared: true }} keys={false} tabs={[
      { key: 'jobs', label: 'Jobs', id: 'activity-jobs-tab', panelId: 'activity-jobs', className: 'xrb-status-item xrb-console-item', selected: true, current: true, tooltip: 'Hide jobs', content: <span>Jobs</span> },
    ]} />`, 'Tabs');
  assert.match(html, /^<div class="xrb-console-tabs" role="tablist" aria-label="Console" data-react-enhance="" data-xrb-keep-hidden-order="" data-xrb-tabs-order="console" data-xrb-tabs-order-shared="">/);
  assert.match(html, /<button type="button" class="xrb-status-item xrb-console-item" id="activity-jobs-tab" data-tab="jobs" role="tab" aria-controls="activity-jobs" aria-selected="true" tabindex="0" data-tooltip="Hide jobs"><span>Jobs<\/span><\/button>/);
});

test('an Item draws the stripe, title, detail, value, note and body the list rows share', async () => {
  const html = await render(`<Item tone="err" className="extra" title="Build" detail="1.2.0" value="Failed" note="Exit 1" body={<p>output</p>} elapsed={250} />`, 'Item');
  assert.equal(html, '<div class="item tone-err extra" data-xrb-animation-elapsed="250"><span class="stripe"></span><div class="main"><div class="title">Build</div><div class="detail">1.2.0</div></div><div class="aside"><div class="value">Failed</div><div class="detail">Exit 1</div></div><div class="body"><p>output</p></div></div>');
  const bare = await render(`<Item tone="ok" title="Ready" />`, 'Item');
  assert.equal(bare, '<div class="item tone-ok"><span class="stripe"></span><div class="main"><div class="title">Ready</div></div><div class="aside"></div></div>');
});

test('a Collapsible names its chevron, heading and body, and marks a folded section', async () => {
  const folded = await render(`<Collapsible name="builds" label="builds" headingId="packages-title" bodyId="packages" className="package-history" collapsed onToggle={() => {}} heading="Builds"><div id="packages" hidden /></Collapsible>`, 'Collapsible');
  assert.equal(folded, '<section class="package-history" aria-labelledby="packages-title" data-collapsible="" data-collapsed=""><div class="collapse-heading" data-collapse-heading=""><h2 id="packages-title">Builds</h2><button type="button" class="xrb-icon-button card-collapse" data-collapse="builds" aria-controls="packages" aria-expanded="false" aria-label="Expand builds" data-tooltip="Expand"><span class="card-chevron" aria-hidden="true"></span></button></div><div id="packages" hidden=""></div></section>');
  const open = await render(`<Card className="app-settings-card" collapsible collapsed={false}><CardHeading className="settings-owner-heading">App</CardHeading></Card>`, 'Card, CardHeading');
  assert.equal(open, '<section class="card app-settings-card" data-collapsible=""><div class="xrb-card-heading settings-owner-heading" data-collapse-heading="">App</div></section>');
});

test('the layout components draw the classes and data attributes the design-system stylesheet lays out', async () => {
  assert.equal(await render(`<Flex gap={12} justify="between" wrap={false} className="settings-toolbar">x</Flex>`, 'Flex'), '<div class="xrb-flex settings-toolbar" data-justify="between" data-gap="12" data-wrap="false">x</div>');
  assert.equal(await render(`<Grid columns={3} className="settings-grid">x</Grid>`, 'Grid'), '<div class="xrb-grid settings-grid" data-columns="3">x</div>');
  assert.equal(await render(`<Panel flush id="hands-viewport" className="hands-viewport">x</Panel>`, 'Panel'), '<section class="xrb-card hands-viewport" id="hands-viewport" data-flush="">x</section>');
  assert.equal(await render(`<Header wrap>x</Header>`, 'Header'), '<header class="xrb-app-bar xrb-app-bar--wrap">x</header>');
  assert.equal(await render(`<Toolbar start="a" center="b" end="c" />`, 'Toolbar'), '<div class="xrb-tab-toolbar">a<div class="xrb-tab-toolbar-center">b</div><div class="xrb-tab-toolbar-end">c</div></div>');
  const split = await render(`<SplitPane id="hands-workspace" first={<i>1</i>} second={<i>2</i>} splitter={{ id: 'hands-splitter', className: 'hands-splitter', label: 'Resize side panel', controls: 'hands-workspace' }} />`, 'SplitPane');
  assert.equal(split, '<main class="xrb-workspace-layout xrb-split-pane" id="hands-workspace"><i>1</i><div role="separator" tabindex="0" id="hands-splitter" class="xrb-resize-handle hands-splitter" aria-orientation="vertical" aria-label="Resize side panel" aria-controls="hands-workspace"></div><i>2</i></main>');
});
