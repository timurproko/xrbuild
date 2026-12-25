// Intent (the ten parts the panel drew as raw markup became React components with no visible change): each component draws the
// exact ids, classes and data attributes the hand-written markup in the workflow card, console drawer, plugin settings,
// progress dialog and header rates carried before. The expected strings are that old markup, typed out.
import assert from 'node:assert/strict';
import test from 'node:test';
import { bundleUi } from './helpers/render-ui.ts';

const render = (jsx: string, imports: string) => bundleUi<() => string>(`import { renderToStaticMarkup } from 'react-dom/server';
  import { ${imports} } from './design-system/components/index.ts';
  export default () => renderToStaticMarkup(${jsx});`).then(draw => draw());

test('a compact Dev server toggle keeps its pill classes, run parameter and busy mark', async () => {
  const html = await render(`<Toggle compact className="dev-server-toggle" busy tooltip="Serve live" id="act-dev" data-run-param="devServer" defaultChecked>Dev server</Toggle>`, 'Toggle');
  assert.equal(html, '<label class="toggle xrb-toggle-pill xrb-toggle-pill-compact dev-server-toggle" aria-busy="true" data-tooltip="Serve live"><input id="act-dev" data-run-param="devServer" type="checkbox" checked=""/> Dev server</label>');
  assert.equal(await render(`<Toggle variant="plain">Autoclose on finish</Toggle>`, 'Toggle'), '<label class="toggle"><input type="checkbox"/> Autoclose on finish</label>');
});

test('a segmented group names itself and marks the chosen button with aria-pressed', async () => {
  const html = await render(`<Segmented label="Platform" className="platform-options"><SegmentedButton data-choice="desktop" selected>Desktop</SegmentedButton><SegmentedButton data-choice="headset" selected={false}>Headset</SegmentedButton></Segmented>`, 'Segmented, SegmentedButton');
  assert.equal(html, '<div class="xrb-segmented platform-options" role="group" aria-label="Platform"><button type="button" data-choice="desktop" aria-pressed="true">Desktop</button><button type="button" data-choice="headset" aria-pressed="false">Headset</button></div>');
});

test('a log filter chip keeps the console classes, tone and a count that holds its widest digits', async () => {
  const named = await render(`<FilterChip className="log-filter job-filter" label="Failed" tone="error" count={12} pressed data-state="failed" aria-label="Failed jobs" data-tooltip="Show failed" />`, 'FilterChip');
  assert.equal(named, '<button type="button" data-state="failed" aria-label="Failed jobs" data-tooltip="Show failed" class="log-filter job-filter xrb-filter-chip" aria-pressed="true" data-tone="error"><span class="xrb-filter-label">Failed</span><span class="n xrb-filter-count" data-digits="2" style="min-width:2ch">12</span></button>');
  const indicator = await render(`<FilterChip className="log-filter" count={3} pressed={false} data-level="warn" aria-label="Warnings" />`, 'FilterChip');
  assert.equal(indicator, '<button type="button" data-level="warn" aria-label="Warnings" class="log-filter xrb-filter-chip" aria-pressed="false"><span class="ico xrb-filter-indicator" aria-hidden="true"></span><span class="n xrb-filter-count" data-digits="1" style="min-width:1ch">3</span></button>');
});

test('spinners draw the ring classes, announce only with a label, and the busy mark follows a button', async () => {
  assert.equal(await render(`<Spinner size="sm" accent label="Saving" className="settings-saving" />`, 'Spinner'), '<span role="status" aria-label="Saving" class="xrb-spinner xrb-spinner-small xrb-spinner-accent settings-saving"></span>');
  assert.equal(await render(`<Spinner accent />`, 'Spinner'), '<span aria-hidden="true" class="xrb-spinner xrb-spinner-accent"></span>');
  assert.equal(await render(`<BusyMark label="Publishing" />`, 'BusyMark'), '<span class="xrb-busy-after" role="status"><span aria-hidden="true" class="xrb-spinner xrb-spinner-small"></span><span class="xrb-visually-hidden">Publishing</span></span>');
});

test('an alert draws the warning box or the error banner and keeps the id the run script fills', async () => {
  assert.equal(await render(`<Alert id="run-warning" data-react-island="" hidden />`, 'Alert'), '<div id="run-warning" data-react-island="" hidden="" class="warning"></div>');
  assert.equal(await render(`<Alert tone="error">Could not save.</Alert>`, 'Alert'), '<div class="xrb-error-banner">Could not save.</div>');
});

test('a disclosure keeps the details element, its class and a summary of its own', async () => {
  assert.equal(await render(`<Disclosure summary="Advanced" className="settings-advanced"><p>Fields</p></Disclosure>`, 'Disclosure'), '<details class="xrb-disclosure settings-advanced"><summary>Advanced</summary><p>Fields</p></details>');
});

test('a rate stat keeps its tone class, data-stat, tooltip and icon, value and unit', async () => {
  const html = await render(`<Stat tone="good" icon="screen" value="60" unit="fps" data-stat="page" data-tooltip="Page rate" />`, 'Stat');
  assert.match(html, /^<span data-stat="page" data-tooltip="Page rate" class="stat good"><span class="stat-icon" aria-hidden="true"><svg .*<\/svg><\/span><b>60<\/b><small>fps<\/small><\/span>$/);
});

test('a job log keeps its copy block, copy action and log class; a console entry keeps its columns', async () => {
  const block = await render(`<CodeBlock variant="log" aria-label="Build output" copy={{ label: 'Copy job log', className: 'job-copy' }}>line</CodeBlock>`, 'CodeBlock');
  assert.match(block, /^<div class="xrb-copy-block"><button [^>]*class="xrb-icon-button xrb-copy-action job-copy"[^>]*aria-label="Copy job log"[^>]*>.*<\/button><pre aria-label="Build output" class="log">line<\/pre><\/div>$/);
  const entry = await render(`<Log id="run-log" role="log"><LogEntry level="warn" data-source="app" badge="app" text="Slow" count={3} time="12:00" /></Log>`, 'Log, LogEntry');
  assert.equal(entry, '<div id="run-log" role="log" class="console"><div data-source="app" class="entry warn"><span class="src"><span class="badge">app</span></span><span class="msg">Slow <span class="count">×3</span></span><span class="time">12:00</span></div></div>');
});

test('a media stage draws its frame and, with no feed, the words over it; a hue slider is never filled', async () => {
  assert.equal(await render(`<Media empty="No media connected." />`, 'Media'), '<div class="xrb-media-stage"><div class="xrb-media-empty">No media connected.</div></div>');
  const slider = await render(`<Slider hue min={0} max={359} />`, 'Slider');
  assert.match(slider, /class="xrb-range xrb-hue"/);
  assert.doesNotMatch(slider, /data-xrb-range-fill/);
});
