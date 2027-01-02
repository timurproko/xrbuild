// Intent: every Debug Test window has the same rows, with one status line as its only secondary title (the captain: "2
// secondary titles that compete ... one secondary title ... not bold a bit bigger style ... under the X of Y subtitle ...
// and this secondary title should update showing what is going on currently or if something broke what is the problem").
// The test name sits small at the top, the step is the large title, the step line is the count alone with one unbroken row
// of dots for the whole test at its right, the status line is the window's first body row at 18.4 px regular, a countdown
// (28 px mono, no label) or the outcome sits at its right, a wait shows a spinner with "Nothing to do", a problem or failure
// is the panel's warning block, and the answers, Other's field and Save are as big as the large buttons (44 px). A run that
// ends by itself stays on its result screen with Close as its only button. The running state is a dot on the top-right corner.
// Runs in a real browser against the Design gallery's Debug test fixtures, which draw the real window with sample runs.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

async function panelUrl(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'debug-test-dialog' });
  const app = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort(), developerMode: false });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  t.after(() => app.close());
  return app.url.replace(/\/$/, '');
}

type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number };
type Reading = {
  test: string; title: string; titleSize: number; titleWeight: string; testSize: number; titleLines: number; heading: Box; headerContent: { left: number; right: number };
  line: string; lineBox: Box; dots: { states: string[]; box: Box; spoken: string } | null;
  statuses: number; status: string; statusSize: number; statusWeight: string; statusBox: Box; bodyTop: number;
  count: { text: string; size: number; mono: boolean; children: number; role: string | null; quiet: boolean } | null; badge: string | null; wait: string | null;
  notices: { tone: string; text: string; stripe: string }[]; errorInk: string; warningInk: string; settings: string[];
  buttons: { text: string; height: number; primary: boolean; pressed: string | null; top: number }[]; other: { input: number; save: number; label: string } | null;
  dot: { name: string | null; color: string; top: number; right: number; success: string; warning: string } | null;
  bold: string[]; width: number; scale: number; headerOverflow: number;
};

// Everything the assertions read from the open window, in one pass after two painted frames.
const READ = `(async () => {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const d = document.querySelector('dialog[aria-labelledby="test-run-title"][open]'), q = selector => d.querySelector(selector), all = selector => [...d.querySelectorAll(selector)];
  const box = e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; };
  const css = (e, name) => getComputedStyle(e)[name], ink = name => { const probe = document.createElement('i'); probe.style.color = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); document.body.append(probe); const color = getComputedStyle(probe).color; probe.remove(); return color; };
  const header = q('.ds-dialog-header'), title = q('.ds-dialog-title'), test = header.querySelector('.ds-help'), line = q('.ds-test-line'), status = q('.ds-dialog-instruction');
  const style = getComputedStyle(header), edge = header.getBoundingClientRect(), frame = d.getBoundingClientRect();
  const row = line.querySelector('.ds-step-dots'), count = q('.ds-countdown'), dot = header.querySelector(':scope > .pill > .run-dot'), input = q('input[aria-label="What did you see?"]');
  const buttons = all('.ds-dialog-frame > button, .ds-dialog-frame button').filter(b => b.textContent.trim() && !header.contains(b)).map(b => ({ text: b.textContent.trim(), height: b.getBoundingClientRect().height, primary: b.classList.contains('primary'), pressed: b.getAttribute('aria-pressed'), top: b.getBoundingClientRect().top }));
  const body = all('.ds-dialog-frame > :not(.ds-dialog-header) :is(p, span, div, dt, dd)').filter(e => e.children.length === 0 && e.textContent.trim() && !e.closest('button') && !e.closest('.state') && !e.closest('.item') && !e.closest('.ds-countdown'));
  return {
    test: test.textContent, title: title.textContent, titleSize: parseFloat(css(title, 'fontSize')), titleWeight: css(title, 'fontWeight'), testSize: parseFloat(css(test, 'fontSize')),
    titleLines: Math.round(title.getBoundingClientRect().height / parseFloat(css(title, 'lineHeight'))), heading: box(q('#test-run-title')),
    headerContent: { left: edge.left + header.clientLeft + parseFloat(style.paddingLeft), right: edge.left + header.clientLeft + header.clientWidth - parseFloat(style.paddingRight) },
    line: line.querySelector('.muted').textContent, lineBox: box(line),
    dots: row ? { states: [...row.querySelectorAll('.ds-step-dot')].map(x => x.dataset.state ?? 'to come'), box: box(row), spoken: row.querySelector('.ds-visually-hidden').textContent } : null,
    statuses: all('.ds-dialog-instruction').length, status: status.textContent, statusSize: parseFloat(css(status, 'fontSize')), statusWeight: css(status, 'fontWeight'), statusBox: box(status), bodyTop: box(header).bottom,
    count: count ? { text: count.querySelector('.ds-countdown-time').textContent, size: parseFloat(css(count.querySelector('.ds-countdown-time'), 'fontSize')), mono: /mono|consolas|courier/i.test(css(count.querySelector('.ds-countdown-time'), 'fontFamily')), children: count.children.length, role: count.getAttribute('role'), quiet: !count.closest('[aria-live], [role=status], [role=alert]') } : null,
    badge: q('.state')?.textContent ?? null, wait: q('.ds-test-wait')?.textContent ?? null,
    notices: all('.item').map(item => ({ tone: [...item.classList].find(name => name.startsWith('tone-')), text: item.textContent.trim(), stripe: css(item.querySelector('.stripe'), 'backgroundColor') })), errorInk: ink('--ds-error'), warningInk: ink('--ds-warning'),
    settings: all('.ds-test-settings > div').map(e => e.textContent), buttons,
    other: input ? { input: input.getBoundingClientRect().height, save: buttons.find(b => b.text === 'Save')?.height ?? 0, label: input.getAttribute('placeholder') } : null,
    dot: dot ? { name: dot.getAttribute('aria-label'), color: css(dot, 'backgroundColor'), top: dot.getBoundingClientRect().top - frame.top - d.clientTop, right: frame.left + d.clientLeft + d.clientWidth - dot.getBoundingClientRect().right, success: ink('--ds-success'), warning: ink('--ds-warning') } : null,
    bold: body.filter(e => Number(css(e, 'fontWeight')) >= 600).map(e => e.textContent.trim()), width: frame.width, scale: Number(d.dataset.scale ?? 1), headerOverflow: header.scrollWidth - header.clientWidth,
  };
})()`;

const CORNER = `(() => {
  const dialog = document.querySelector('dialog[open]'), grip = dialog.querySelector('.ds-dialog-resize');
  const frame = dialog.getBoundingClientRect(), box = grip.getBoundingClientRect();
  return [box.left < frame.right && box.right > frame.right, box.top < frame.bottom && box.bottom > frame.bottom,
    document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === grip];
})()`;

test('every Debug Test window has the same rows: one status line under the count, a spinner on waits, warning blocks, 44 px answers and a result screen', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const open = async (state: string, width = 900) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await navigate(`${base}/gallery/fixtures/dialogs.html?state=test-${state}`, "document.documentElement.dataset.fixtureReady === 'true'");
      const reading = await evaluate(READ) as Reading;
      assert.deepEqual(await evaluate(CORNER), [true, true, true], `${state}: the grip straddles the corner and can be grabbed`);
      return reading;
    };
    const shot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    };
    // The rows every window shares, whatever it says.
    const rows = (r: Reading, what: string) => {
      assert.equal(r.statuses, 1, `${what}: one status line, the only secondary title`);
      assert.deepEqual([r.statusSize, r.statusWeight], [18.4, '400'], `${what}: the status line is 18.4 px, regular`);
      assert.deepEqual([r.titleSize, r.titleWeight, r.testSize], [24, '700', 11.52], `${what}: the test name is small, the step is the large title`);
      assert.ok(r.statusBox.top >= r.bodyTop && r.statusBox.top - r.bodyTop < 40, `${what}: the status line is the body's first row`);
      assert.ok(r.statusBox.top >= r.lineBox.bottom, `${what}: the status line is under the step line`);
      assert.match(r.line, /^\d+ of \d+$/, `${what}: the step line is the count alone: ${r.line}`);
      assert.deepEqual(r.bold, [], `${what}: no bold line competes with the status line`);
      assert.ok(r.headerOverflow <= 0, `${what}: nothing runs past the header`);
      assert.ok(Math.abs(r.heading.left - r.headerContent.left) <= 0.5 && Math.abs(r.heading.right - r.headerContent.right) <= 0.5, `${what}: the title takes the header's full width`);
    };
    const runningDot = (r: Reading, name: string, color: 'success' | 'warning') => {
      assert.ok(r.dot, 'the window has its running dot');
      assert.equal(r.dot.name, name);
      assert.equal(r.dot.color, r.dot[color]);
      assert.ok(Math.abs(r.dot.top - 8) <= 0.5 && Math.abs(r.dot.right - 10) <= 0.5, `the dot sits on the top-right corner: ${r.dot.top}, ${r.dot.right}`);
    };

    // A question: Yes, No and Other at 44 px, and the whole test's dots on the step line.
    const asking = await open('question');
    await shot('debug-test-window-question');
    rows(asking, 'a question');
    assert.deepEqual([asking.test, asking.title, asking.line, asking.status], ['Headset Hands and Controllers', 'Controllers only', '2 of 3', 'Point at a button. Is the dot on it?']);
    assert.equal(asking.dots?.states.length, 12, 'one unbroken row of dots for the whole test');
    assert.deepEqual(asking.dots?.states.slice(0, 6), ['done', 'done', 'done', 'done', 'current', 'to come']);
    assert.equal(asking.dots?.spoken, 'Part 5 of 12');
    assert.ok(asking.dots!.box.right <= asking.lineBox.right + 0.5 && asking.dots!.box.left > asking.lineBox.left + 20, 'the dots sit at the step line\'s right');
    assert.deepEqual(asking.buttons.map(b => [b.text, Math.round(b.height)]), [['Yes', 44], ['No', 44], ['Other', 44]]);
    assert.equal(asking.wait, null, 'a question has no spinner');
    runningDot(asking, 'Waiting for you', 'warning');
    await evaluate(`[...document.querySelectorAll('dialog button')].find(b => b.textContent.trim() === 'Other').click()`);
    const other = await evaluate(READ) as Reading;
    await shot('debug-test-window-other');
    assert.deepEqual([other.other?.label, Math.round(other.other?.input ?? 0), Math.round(other.other?.save ?? 0)], ['What did you see?', 44, 44], 'Other\'s field and Save are as big as the answers');
    assert.equal(other.buttons.find(b => b.text === 'Other')?.pressed, 'true', 'Other stays highlighted while its field is open');

    // Working: the status says what happens, a spinner says there is nothing to do, and there are no buttons.
    const working = await open('working');
    rows(working, 'working');
    assert.deepEqual([working.status, working.wait, working.buttons, working.dots], ['Moving the app to monitor 2 of 2', 'Nothing to do', [], null]);
    assert.equal(working.line, '5 of 5', 'the count alone, with no word Step');
    runningDot(working, 'Running', 'success');

    // An instruction with a setting: the setting is a name and value under the line, never in its place.
    const sync = await open('instruction');
    rows(sync, 'an instruction');
    assert.deepEqual([sync.status, sync.settings, sync.wait, sync.line], ['Keep one hand moving in view', ['Sync render with trackingOn'], null, '1 of 1']);
    assert.ok(sync.count && /^(?:1:00|0:5[89])$/.test(sync.count.text), `a minute counts down: ${sync.count?.text}`);

    // A countdown is 28 px mono with no label, and keeps the status line's row.
    assert.deepEqual([sync.count.size, sync.count.mono, sync.count.children, sync.count.role, sync.count.quiet], [28, true, 1, 'timer', true]);
    assert.ok(sync.count && sync.statusBox.right <= (await evaluate(`document.querySelector('.ds-countdown').getBoundingClientRect().left`) as number) + 0.5, 'the countdown sits at the status line\'s right');

    // A confirm press keeps its one button in its own words; a problem and a failure are the panel's warning block.
    const confirm = await open('confirm');
    assert.deepEqual(confirm.buttons.map(b => [b.text, b.primary]), [['Screen is dark', true]], 'one primary button, no Other');
    const broken = await open('broken');
    await shot('debug-test-window-broken');
    rows(broken, 'broken');
    assert.equal(broken.status, 'The app did not draw on the headset');
    assert.deepEqual(broken.notices.map(n => [n.tone, n.text]), [['tone-warn', 'Put on the headset to wake it, then try again.']], 'an amber block says what to do');
    assert.equal(broken.notices[0].stripe, broken.warningInk);
    assert.deepEqual(broken.buttons.map(b => [b.text, b.primary]), [['Retry', true], ['Save failure', false]], 'both retry words are Retry');
    runningDot(broken, 'Blocked', 'warning');
    const problem = await open('problem');
    rows(problem, 'a problem while running');
    assert.deepEqual([problem.status, problem.notices.map(n => n.tone), problem.buttons], ['No hand seen yet', ['tone-warn'], []]);

    // A run that ended by itself stays on its result: the outcome at the status line's right, what broke in a red block,
    // the step it ended on, Close alone, and no running dot.
    const failed = await open('failed');
    await shot('debug-test-window-failed');
    rows(failed, 'failed');
    assert.deepEqual([failed.title, failed.line, failed.badge, failed.dot], ['Stop while the app is launching', '3 of 5', 'Failed', null]);
    assert.equal(failed.status, 'The app started after Stop');
    assert.deepEqual(failed.notices.map(n => [n.tone, n.text]), [['tone-err', 'App launch on desktop failed: Stop while launching: the app started after Stop.']]);
    assert.equal(failed.notices[0].stripe, failed.errorInk, 'a red block says what failed');
    assert.deepEqual(failed.buttons.map(b => [b.text, b.primary, Math.round(b.height)]), [['Close', true, 44]], 'Close is the only button');
    const done = await open('done');
    assert.deepEqual([done.badge, done.status, done.notices, done.buttons.map(b => b.text)], ['Done', 'All 3 steps done', [], ['Close']]);
    const lost = await open('lost');
    assert.deepEqual([lost.status, lost.badge, lost.notices.map(n => n.text)], ['A prerequisite is no longer ready', 'Failed', ['Android platform-tools (adb) are missing. See Prerequisites, then start again.']]);

    // The whole row does not fit beside the count: only the current step's dots show.
    const narrow = await open('long-row', 420);
    assert.equal(narrow.dots?.states.length, 21, 'only the current step\'s dots when the row does not fit');
    assert.equal((await open('long-row', 1400)).dots?.states.length, 21, 'the window keeps its width, so the row still does not fit');

    // Longest step name of any test: the title wraps inside the header, and the status line stays one row.
    const longest = await open('long-title', 360);
    assert.equal(longest.title, 'Foveation 0, then 1 · Anti-aliasing On, layer without depth');
    rows(longest, 'the longest step name');
  });
});

// Intent: the captain's "hwo much i need to wait": a timed wait counts down each second in the test window, from the
// deadline the run gives, as m:ss at the status line's right, with no label. The count keeps its width, screen readers do not
// hear every second, and at zero the line says what the step does next, never 0:00.
test('a timed wait counts down each second beside its line and at zero says what comes next', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 760, deviceScaleFactor: 1, mobile: false });
    const COUNT = `(() => { const dialog = document.querySelector('dialog[aria-labelledby="test-run-title"][open]'), count = dialog.querySelector('.ds-countdown');
      const line = dialog.querySelector('.ds-dialog-instruction');
      return { line: line.textContent, count: count ? { text: count.firstElementChild.textContent, parts: count.children.length, role: count.getAttribute('role'),
        live: count.closest('[aria-live], [role=status], [role=alert]') ? 'spoken' : 'quiet', width: count.getBoundingClientRect().width, top: count.getBoundingClientRect().top, lineTop: line.getBoundingClientRect().top } : null };
    })()`;
    type Count = { line: string; count: { text: string; parts: number; role: string; live: string; width: number; top: number; lineTop: number } | null };
    await navigate(`${base}/gallery/fixtures/dialogs.html?state=test-wait`, "document.documentElement.dataset.fixtureReady === 'true'");
    const long = await evaluate(COUNT) as Count;
    assert.equal(long.line, 'Cable: asleep');
    assert.ok(long.count && /^0:4[12]$/.test(long.count.text), `a 42 s wait shows its time left: ${long.count?.text}`);
    assert.deepEqual([long.count.parts, long.count.role, long.count.live], [1, 'timer', 'quiet'], 'the time alone, in a timer no one hears each second');
    assert.ok(Math.abs(long.count.top - long.count.lineTop) <= 12, 'the count sits beside its line');
    // A 3 s wait that runs its full time: read it ten times a second until it ends.
    await navigate(`${base}/gallery/fixtures/dialogs.html?state=test-wait-3`, "document.documentElement.dataset.fixtureReady === 'true'");
    const seen: Count[] = [];
    for (const end = Date.now() + 4500; Date.now() < end; await new Promise(resolve => setTimeout(resolve, 100))) seen.push(await evaluate(COUNT) as Count);
    const counting = seen.filter(reading => reading.count), shown = [...new Set(counting.map(reading => reading.count!.text))];
    assert.deepEqual(shown, ['0:03', '0:02', '0:01'].slice(3 - shown.length), `each second shows in turn: ${shown}`);
    assert.ok(shown.length >= 2, 'the count moves on each second');
    assert.ok(counting.every(reading => reading.line === 'Cable: settling'), 'the line keeps its words while it counts');
    assert.equal(new Set(counting.map(reading => reading.count!.width)).size, 1, 'the count keeps its width');
    assert.deepEqual(seen.at(-1), { line: 'Reading the Quest idle.', count: null }, 'at zero the line says what the step does next, with no 0:00');
    assert.ok(!seen.some(reading => reading.count?.text === '0:00'));
  });
});

// Intent: the captain's "in headset i can see bigger to not have eyes heart": the window's corner handle scales every row in
// proportion, and the text sizes above are those of the smallest, default size.
test('the window scales every row in proportion with its size, from the default text sizes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    const state = `${base}/gallery/fixtures/dialogs.html?state=test-question`;
    await navigate(state, "document.documentElement.dataset.fixtureReady === 'true'");
    const normal = await evaluate(READ) as Reading;
    // Drag the corner handle out, as a controller ray does in the headset.
    const grip = await evaluate(`(() => { const r = document.querySelector('dialog[open] .ds-dialog-resize').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...grip });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...grip, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: grip.x + 100, y: grip.y + 80, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: grip.x + 220, y: grip.y + 180, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: grip.x + 220, y: grip.y + 180, button: 'left', clickCount: 1 });
    await new Promise(resolve => setTimeout(resolve, 200));
    const big = await evaluate(READ) as Reading;
    assert.deepEqual(await evaluate(CORNER), [true, true, true], 'dragging keeps the grip attached to the larger window');
    assert.ok(big.scale > 1.2, `the window grew: ${big.scale}`);
    assert.deepEqual([normal.statusSize, normal.titleSize, normal.testSize], [18.4, 24, 11.52], 'the default size holds the designed text sizes');
    for (const [what, a, b] of [['window', normal.width, big.width], ['status line', normal.statusBox.height, big.statusBox.height], ['step dots', normal.dots!.box.width, big.dots!.box.width], ['answers', normal.buttons[0].height, big.buttons[0].height]] as const)
      assert.ok(Math.abs(b / a - big.scale) < 0.04 * big.scale, `the ${what} grows in proportion (${big.scale}): ${a} to ${b}`);
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 245, deviceScaleFactor: 1, mobile: false });
    await navigate(`${base}/gallery/fixtures/dialogs.html?state=test-recorder-video-failed`, "document.documentElement.dataset.fixtureReady === 'true'");
    assert.equal((await evaluate(READ) as Reading).scale, 1, 'a short viewport keeps the minimum scale');
    assert.deepEqual(await evaluate(CORNER), [true, true, true], 'the failed result keeps a grabbable corner when its contents scroll');
  });
});
