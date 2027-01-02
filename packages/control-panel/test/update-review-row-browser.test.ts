import assert from 'node:assert/strict';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

async function panelUrl(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'update-review-row' });
  const app = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort(), developerMode: false });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  t.after(() => app.close());
  return app.url.replace(/\/$/, '');
}
const fixture = (base: string, state: string) => `${base}/gallery/fixtures/dialogs.html?state=${state}`;
const fixtureReady = "document.documentElement.dataset.fixtureReady === 'true' && !!document.querySelector('dialog[open]')";
// An empty inline-block sits with its bottom edge on the baseline of the line it is in.
const BASELINE = `el => { const probe = document.createElement('span'); probe.style.cssText = 'display:inline-block;width:0;height:0'; el.prepend(probe); const y = probe.getBoundingClientRect().bottom; probe.remove(); return y; }`;
// The line boxes of an element's own text, by their tops: a title that wraps has one per line.
const TEXT_LINES = `el => { const range = document.createRange(); range.selectNodeContents(el); return [...new Map(Array.from(range.getClientRects(), r => [Math.round(r.top), r])).values()]; }`;
// The type the time is drawn in: everything that decides how its text looks.
const TYPE = `el => { const s = getComputedStyle(el); return { fontFamily: s.fontFamily, fontSize: s.fontSize, fontWeight: s.fontWeight, fontStyle: s.fontStyle, color: s.color, fontVariantNumeric: s.fontVariantNumeric, letterSpacing: s.letterSpacing, lineHeight: s.lineHeight, textTransform: s.textTransform }; }`;

interface Row { group: string; name: string; hasTime: boolean; lines: number; hasValue: boolean; hasDetails: boolean; detailsBaseline: number | null; timeBaseline: number; timeRight: number; rowRight: number; titleRight: number; gap: number; timeBelowTitle: boolean; timeOnSummary: boolean; timeAboveCode: boolean | null }
const ROWS = `(() => {
  const baseline = ${BASELINE}, lines = ${TEXT_LINES};
  return Array.from(document.querySelectorAll('dialog[open] .ds-update-changes .list'), list => Array.from(list.querySelectorAll(':scope > .item'), item => {
    const title = item.querySelector('.title'), value = item.querySelector('.value'), time = item.querySelector('.job-time'), summary = item.querySelector('details > summary');
    if (!time) return { group: list.getAttribute('aria-label'), name: title.textContent, hasTime: false };
    const titleLines = lines(title), timeBox = lines(time).at(-1), code = item.querySelector('details[open] .ds-copy-block'), style = getComputedStyle(item);
    return { group: list.getAttribute('aria-label'), name: title.textContent, hasTime: true, lines: titleLines.length,
      hasValue: !!value, rowRight: item.getBoundingClientRect().right - parseFloat(style.paddingRight), titleRight: title.getBoundingClientRect().right, gap: parseFloat(style.columnGap),
      hasDetails: !!summary, detailsBaseline: summary ? baseline(summary) : null, timeBaseline: baseline(time),
      timeRight: timeBox.right, timeBelowTitle: timeBox.top >= titleLines.at(-1).bottom - 1,
      timeOnSummary: !!summary && time.parentElement === summary,
      timeAboveCode: code ? timeBox.bottom <= code.getBoundingClientRect().top : null };
  })).flat();
})()`;

function assertJobsRows(rows: Row[], width: number) {
  assert.deepEqual([...new Set(rows.map(row => row.group))], ['Core changes', 'Workspace changes'], `${width} px: both checkouts list their changes`);
  for (const row of rows) {
    const at = `${width} px, ${row.name}`;
    assert.ok(row.hasTime, `${at}: the time is drawn as a Jobs time`);
    assert.equal(row.hasValue, false, `${at}: nothing stands at the right of the title`);
    assert.ok(row.rowRight - row.titleRight <= row.gap + 1, `${at}: the title runs across the row (${row.titleRight} against ${row.rowRight})`);
    assert.ok(Math.abs(row.timeRight - row.rowRight) <= 1, `${at}: the time ends at the row's right edge (${row.timeRight} against ${row.rowRight})`);
    assert.ok(row.timeBelowTitle, `${at}: the time is on the line under the title`);
    if (row.hasDetails) {
      assert.ok(row.timeOnSummary, `${at}: the time is on the Details line`);
      assert.ok(Math.abs(row.timeBaseline - row.detailsBaseline!) < 0.5, `${at}: Details and the time share a baseline (${row.detailsBaseline} against ${row.timeBaseline})`);
    }
  }
  // The captain's ask: "make name shown as #XXX {title}". The number leads the title in its own line and type; a change
  // without a pull request shows its name alone.
  assert.deepEqual(rows.map(row => row.name.match(/^#\d+ /)?.[0] ?? row.name), ['#101 ', '#99 ', '#12 ', 'chore(example): rename the sample folder'], `${width} px: each number leads its title`);
  // The fixture's Workspace changes have no Details, so their time stands alone on the second line.
  assert.ok(rows.some(row => row.hasDetails) && rows.some(row => !row.hasDetails), `${width} px: rows with and without Details`);
  assert.ok(rows.some(row => row.lines > 1), `${width} px: a long title wraps`);
}

// The captain's ask for the Update review: "Make alignment for min ago with details as we have in drawe and make it uses
// same text style as in jobs seconds". Each change is a Jobs row: its number leading its title, Details and how long
// ago it merged on the next, the time at the right edge in the very type the Jobs drawer draws a job's seconds in.
test('each Update change is laid out as a Jobs row, its time on the Details line in the Jobs time type, wide and narrow', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const reviewTypes: unknown[] = [];
    for (const width of [1000, 420]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
      await navigate(fixture(base, 'update-review'), fixtureReady);
      await evaluate('document.fonts.ready.then(() => true)');
      assertJobsRows(await evaluate(ROWS) as Row[], width);
      // Opening Details keeps the time on its line, above the text it opens.
      await evaluate(`document.querySelector('dialog[open] .ds-update-changes details').open = true`);
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      const rows = await evaluate(ROWS) as Row[];
      assertJobsRows(rows, width);
      assert.equal(rows.filter(row => row.timeAboveCode === true).length, 1, `${width} px: the open Details shows its text under the time`);
      reviewTypes.push(...await evaluate(`Array.from(document.querySelectorAll('dialog[open] .ds-update-changes .job-time'), ${TYPE})`) as unknown[]);
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/calibration/', `${base}/`).href, `['jobs','log','debug'].every(id => document.querySelector('.ds-status-bar [data-console-item="' + id + '"]')) && !!document.xrbConsole`);
    await evaluate(`(() => { const c = document.xrbConsole, start = Date.now() - 14000;
      c.jobs.set(1, { id: 1, state: 'done', kind: 'host-rebuild', title: 'Rebuild: Sample', cancellable: false, queuedMs: start, startedMs: start, endedMs: start + 14000, lines: ['Sample built.'] }); c.jobsChanged();
      document.querySelector('[data-console-item=jobs]').click(); })()`);
    for (let i = 0; i < 100 && !await evaluate(`!!document.querySelector('#jobs [data-job] .job-time')?.getClientRects().length`); i++) await sleep(20);
    const jobs = await evaluate(`(${TYPE})(document.querySelector('#jobs [data-job] .job-time'))`);
    assert.equal(reviewTypes.length, 8, 'four changes, wide and narrow');
    for (const type of reviewTypes) assert.deepEqual(type, jobs, 'the review time is drawn in the Jobs time type');
  });
});

// The captain's ask for the Update review's icon: "make icon with arrow down shown inside circle blue same as we have check
// or X icons so it more consistent maybe make arrow also aligned as style". The arrow is drawn in the check and error marks'
// ring, line and place beside the title, centred in the ring, in the panel's blue.
test('the Update review heads with the circled arrow, drawn and placed as the done and failed dialogs\' check and X', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false });
    const marks: Record<string, any> = {};
    for (const state of ['update-review', 'success', 'failure']) {
      await navigate(fixture(base, state), fixtureReady);
      marks[state] = await evaluate(`(() => {
        const header = document.querySelector('dialog[open] .ds-progress-status'), slot = header.querySelector('.ds-progress-status-icon');
        const svg = Array.from(slot.querySelectorAll('svg')).find(s => s.getClientRects().length), ring = svg.querySelector('circle'), glyph = svg.querySelector('path');
        const box = svg.getBoundingClientRect(), title = header.querySelector('h3').getBoundingClientRect(), g = glyph.getBBox();
        const blue = document.createElement('i'); blue.style.color = 'var(--ds-interactive)'; document.body.append(blue); const interactive = getComputedStyle(blue).color; blue.remove();
        return { size: [box.width, box.height], ring: ring && [ring.getAttribute('r'), getComputedStyle(ring).strokeWidth], line: getComputedStyle(glyph).strokeWidth,
          gap: Math.round(title.left - box.right), top: Math.round(box.top - title.top), centre: [g.x + g.width / 2, g.y + g.height / 2],
          color: getComputedStyle(svg).color, interactive };
      })()`);
    }
    const shape = ({ size, ring, line, gap, top }: Record<string, unknown>) => ({ size, ring, line, gap, top }), arrow = marks['update-review'];
    for (const state of ['success', 'failure']) assert.deepEqual(shape(arrow), shape(marks[state]), `the arrow's ring, line, size and place match the ${state} dialog's mark`);
    assert.deepEqual(arrow.centre, [14, 14], 'the arrow is centred in its ring');
    assert.equal(arrow.color, arrow.interactive, 'the arrow is in the panel\'s blue');
  });
});

// The captain's asks for the Update review: "fix scrol placement it need to be moved to right" and "make modal not expands to
// full height it should stay normal size", the size of the Updating view. A long list scrolls in the log's place at the log's
// size, so pressing Update keeps the dialog's size, and its bar runs in the dialog's side padding, right of the rows.
test('Update review and job progress scroll only their body, including in short windows', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await navigate(fixture(base, 'update-review'), fixtureReady);
    const show = (call: string) => evaluate(`(async () => { const m = await import('/features/console/rebuild-dialog.ts'), c = m.rebuildProgressDialog({ storage: null, idPrefix: 'ds-example' }); ${call}; return true; })()`);
    const until = async (expr: string, message: string) => { for (let i = 0; i < 100 && !await evaluate(expr); i++) await sleep(20); assert.ok(await evaluate(expr), message); };
    const size = `(() => { const r = document.querySelector('dialog[open]').getBoundingClientRect(); return [r.width, r.height]; })()`;
    const repositories = `['core', 'workspace'].map((role, group) => ({ role, state: 'ok', error: null, defaultBranch: 'main', tip: 'a'.repeat(40),
      changes: Array.from({ length: group ? 3 : 63 }, (_, i) => ({ sha: String(100 * group + i).padStart(40, 'a'), name: 'fix(example): sample change ' + (i + 1), pull: 100 + i,
        body: Array.from({ length: 40 }, () => 'Sample description.').join(String.fromCharCode(10)), at: new Date(Date.now() - (i + 1) * 3600000).toISOString() })) }))`;
    await show(`c.showReview(m.reviewPresentation({ phase: 'result', read: { checkedMs: Date.now(), repositories: ${repositories} } }), {})`);
    const bar = `[...document.querySelectorAll('dialog[open] .ds-scrollbar-y:not([hidden])')].find(b => document.getElementById(b.getAttribute('aria-controls'))?.matches('.ds-update-changes'))`;
    await until(`document.querySelectorAll('dialog[open] .ds-update-changes .item').length === 66 && !!${bar}`, 'the long list scrolls');
    const overflow = `(() => { const d = document.querySelector('dialog[open]'); return d.scrollHeight - d.clientHeight; })()`;
    assert.equal(await evaluate(overflow), 0, 'the Workspace heading cannot overflow the dialog below the long Core list');
    const review = await evaluate(`(() => { const d = document.querySelector('dialog[open]'), rows = [...d.querySelectorAll('.ds-update-changes .item')].map(r => r.getBoundingClientRect().right);
      const update = d.querySelector('[data-ds-rebuild-update]').getBoundingClientRect(), track = ${bar}.getBoundingClientRect();
      return { size: ${size}, rowsEnd: Math.max(...rows), updateEnd: update.right, barStart: track.left, barEnd: track.right, dialogEnd: d.getBoundingClientRect().right }; })()`);
    assert.equal(review.rowsEnd, review.updateEnd, 'the rows end in line with the Update button');
    assert.ok(review.barStart >= review.rowsEnd && review.barEnd <= review.dialogEnd, `the bar runs in the dialog's side padding (${review.barStart}-${review.barEnd}, rows end at ${review.rowsEnd}, dialog at ${review.dialogEnd})`);
    await show(`c.show({ id: 1, kind: 'update', title: 'Update', state: 'running', lines: [], step: 'check', error: null })`);
    await until(`!!document.querySelector('dialog[open] .ds-copy-block:not([hidden]) .log') && document.querySelector('dialog[open] .ds-update-changes').hidden`, 'Update shows its log');
    assert.deepEqual(await evaluate(size), review.size, 'the review and the Updating view share one size');

    await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 300, deviceScaleFactor: 1, mobile: false });
    await show(`c.showReview(m.reviewPresentation({ phase: 'result', read: { checkedMs: Date.now(), repositories: ${repositories} } }), {})`);
    await until(`!!${bar}`, 'the short review shows its list scrollbar');
    const short = await evaluate(`(() => {
      const d = document.querySelector('dialog[open]'), list = d.querySelector('.ds-update-changes');
      const controls = [...d.querySelectorAll('.ds-progress-status, [data-ds-rebuild-x], [data-ds-rebuild-update]')];
      const positions = () => controls.map(e => e.getBoundingClientRect().top);
      const top = positions(), details = list.querySelector('details');
      details.open = true;
      const pre = details.querySelector('pre');
      list.scrollTop = list.scrollHeight;
      d.scrollTop = d.scrollHeight;
      return { top, bottom: positions(), listScrolls: list.scrollTop > 0, detailsScroll: pre.scrollHeight - pre.clientHeight, dialogScroll: d.scrollTop,
        controlsFit: controls.every(e => e.getBoundingClientRect().top >= d.getBoundingClientRect().top && e.getBoundingClientRect().bottom <= d.getBoundingClientRect().bottom) };
    })()`);
    assert.deepEqual(short, { top: short.top, bottom: short.top, listScrolls: true, detailsScroll: 0, dialogScroll: 0, controlsFit: true });

    await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 240, deviceScaleFactor: 1, mobile: false });
    await show(`c.show({ id: 2, kind: 'host-rebuild', title: 'Rebuild', state: 'running', lines: Array(100).fill('Rebuild output'), error: null })`);
    await until(`!!document.querySelector('dialog[open] .ds-copy-block:not([hidden]) .log')`, 'Rebuild shows its log');
    const log = await evaluate(`(() => { const d = document.querySelector('dialog[open]'), log = d.querySelector('.ds-copy-block:not([hidden]) .log');
      return { scrolls: log.scrollHeight > log.clientHeight, actionsFit: d.querySelector('.ds-dialog-actions').getBoundingClientRect().bottom <= d.getBoundingClientRect().bottom }; })()`);
    assert.deepEqual(log, { scrolls: true, actionsFit: true });
    assert.equal(await evaluate(overflow), 0, 'the short Rebuild dialog fits above and below its independently scrolling log');
  });
});
