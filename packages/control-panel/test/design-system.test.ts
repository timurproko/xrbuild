import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lifecycleStatusLabel, recordingCounter, sentenceText } from '../ui/design-system/design-system.js';
import { dotStylePicture } from '../ui/design-system/components/dot-style-picture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { withBrowser } from './browser-fixture.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

const chrome = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 };

// The panel design system uses sentence case for supplied help and status text.
test('shared helper copy is sentence-cased and punctuated', () => {
  assert.equal(sentenceText('stationary, motion or invalid'), 'Stationary, motion or invalid.');
  assert.equal(sentenceText('integer: 1 or 2.'), 'Integer: 1 or 2.');
  assert.equal(sentenceText('100% is the room as it is'), '100% is the room as it is.', 'a leading number keeps the next word as written');
});

// Intent: the Dot style's preview is a filled circle as wide as the Ring preview's outer edge.
test('the Dot style picture fills a circle as wide as the Ring picture', () => {
  const circles = (style: 'dot' | 'ring') => [...decodeURIComponent(dotStylePicture(style, '#fff')).matchAll(/<circle ([^>]*)\/>/g)]
    .map(([, attributes]) => Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])));
  const [dot] = circles('dot'), [ring] = circles('ring');
  assert.equal(dot.fill, '#fff', 'the dot is filled');
  assert.equal(Number(dot.r), Number(ring.r) + Number(ring['stroke-width']) / 2, 'its edge is the ring\'s outer edge');
});

// The shared run control distinguishes an idle panel from a stopped session and a session reporting its first frame.
test('lifecycle captions distinguish idle, stopped, launching and active sessions', () => {
  assert.equal(lifecycleStatusLabel('idle'), 'Ready');
  assert.equal(lifecycleStatusLabel('idle', { startedMs: 123 }), 'Stopped');
  assert.equal(lifecycleStatusLabel('starting', { pageFps: 60 }), 'Running');
  for (const [phase, label] of Object.entries({ 'not-started': 'Ready', starting: 'Starting', waiting: 'Waiting', running: 'Running', 'no-hands': 'No hands', rejected: 'Dropped', stalled: 'Stalled', stopping: 'Stopping', stopped: 'Stopped', failed: 'Failed', cleanup: 'Cleanup', occupied: 'Busy' })) {
    assert.equal(lifecycleStatusLabel(phase), label);
  }
});

// The recording status is the counter alone, with hours only after the first hour has elapsed.
test('the recording counter reads minutes and seconds, and hours from an hour on', () => {
  assert.equal(recordingCounter(0), '00:00');
  assert.equal(recordingCounter(46999), '00:46', 'a second counts once it has passed');
  assert.equal(recordingCounter(3599000), '59:59');
  assert.equal(recordingCounter(3600000), '1:00:00');
  assert.equal(recordingCounter(-500), '00:00');
});

// Shared dropdowns keep the field in place while choices load, and the closed button summarizes actual selections.
test('dropdown labels reflect loading, no choice, one choice and several choices without losing the control', chrome, async t => {
  const { server } = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${server.url}design?page=select`, `!!document.querySelector('[name="sample-busy"]') && !document.querySelector('[data-page-pending]')`);
    const button = (name: string) => `document.querySelector('[name="${name}"]').closest('.dropdown').querySelector('.dropdown-btn')`;
    assert.deepEqual(await evaluate(`(() => { const b = ${button('sample-busy')}; b.click(); return [b.textContent.trim(), b.disabled, !!document.querySelector('[role="listbox"]')]; })()`), ['Checking…', true, false]);
    const single = button('sample-select');
    const before = await evaluate(`${single}.getBoundingClientRect().height`);
    await evaluate(`(async () => {
      const input = document.querySelector('[name="sample-select"]');
      input.value = '';
      const { drawDropdown } = await import('/design-system/design-system.js');
      drawDropdown(input.closest('.dropdown'));
    })()`);
    assert.deepEqual(await evaluate(`[${single}.textContent.trim(), ${single}.getBoundingClientRect().height]`), ['', before]);

    const multiple = button('sample-multi');
    const choose = async (label: string) => evaluate(`(() => {
      const b = ${multiple}; if (b.getAttribute('aria-expanded') !== 'true') b.click();
      [...document.querySelectorAll('[role="option"] .ds-option-label')].find(o => o.textContent === ${JSON.stringify(label)}).click();
    })()`);
    assert.equal(await evaluate(`${multiple}.textContent.trim()`), '2 selected');
    await choose('Three');
    assert.equal(await evaluate(`${multiple}.textContent.trim()`), 'One');
    await choose('One');
    assert.equal(await evaluate(`${multiple}.textContent.trim()`), 'None');
  });
});

// The dropdown must open above its owning modal, not behind the top layer; the same control on the page opens normally.
test('the shared floating host follows the dropdown into a modal', chrome, async t => {
  const { server } = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${server.url}design?page=select`, `!!document.querySelector('[name="sample-select"]')`);
    const open = `document.querySelector('[name="sample-select"]').closest('.dropdown').querySelector('.dropdown-btn').click()`;
    await evaluate(open);
    assert.equal(await evaluate(`document.querySelector('[role="listbox"]').parentElement === document.body`), true);
    await evaluate(`document.body.click(); const dialog = document.createElement('dialog'); document.body.append(dialog); dialog.append(document.querySelector('[name="sample-select"]').closest('.dropdown')); dialog.showModal();`);
    await evaluate(open);
    assert.equal(await evaluate(`document.querySelector('[role="listbox"]').parentElement === document.querySelector('dialog:modal')`), true, 'the open list belongs to the top-layer dialog');
    await evaluate(`document.querySelector('[role="listbox"] [role="option"]:last-child').click()`);
    assert.equal(await evaluate(`document.querySelector('[name="sample-select"]').value`), 'three', 'the list stays interactive inside the modal');
  });
});

// The standard Start/Stop control, small icon toolbar and range variants are checked on Design's actual components.
test('run buttons and slider variants preserve their geometry, and only the loading icon spins', chrome, async t => {
  const { server } = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const motion = (value: 'no-preference' | 'reduce') => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    await motion('no-preference');
    await navigate(`${server.url}gallery/fixtures/run-dock.html?state=idle`, `document.documentElement.dataset.fixtureReady === 'true'`);
    const button = `document.querySelector('button[aria-label="Start"]')`;
    const size = () => evaluate(`(() => { const b = ${button}, r = b.getBoundingClientRect(); return [r.width, r.height]; })()`);
    const idle = await size();
    assert.ok(idle[0] > 0 && Math.abs(idle[0] - idle[1]) <= 2, 'Start is square including the run control border');
    const idleInk = await evaluate(`getComputedStyle(${button}).color`);
    const point = await evaluate(`(() => { const r = ${button}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    await evaluate(`Promise.all(${button}.getAnimations().map(a => a.finished))`);
    assert.notEqual(await evaluate(`getComputedStyle(${button}).color`), idleInk, 'hover changes the paint, not the size');
    assert.deepEqual(await size(), idle);

    await navigate(`${server.url}design?page=slider`, `!!document.querySelector('#example-range-hue')`);
    const sizes = await evaluate(`['example-range', 'example-range-plain', 'example-range-hue'].map(id => {
      const {height} = document.getElementById(id).getBoundingClientRect(); return height;
    })`);
    assert.ok(sizes[0] > 0);
    assert.deepEqual(sizes, [sizes[0], sizes[0], sizes[0]], 'all three variants retain the same control height');
    for (const [id, value] of [['example-range', '41'], ['example-range-plain', '41'], ['example-range-hue', '181']]) {
      await evaluate(`document.getElementById('${id}').focus()`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
      assert.equal(await evaluate(`document.getElementById('${id}').value`), value);
    }

    await navigate(`${server.url}design?page=icon-button`, `!!document.querySelector('button[aria-label="Loading"]')`);
    const icons = await evaluate(`['Settings, small', 'Refresh', 'Reset', 'Loading', 'Disabled'].map(label => {
      const b = document.querySelector('button[aria-label="' + label + '"]'), svg = b.querySelector('svg'), r = b.getBoundingClientRect(), i = svg.getBoundingClientRect();
      return { offset: Math.abs((r.left + r.right - i.left - i.right) / 2), spin: getComputedStyle(svg).animationName, path: svg.querySelector('path')?.getAttribute('d') ?? null };
    })`);
    assert.ok(icons[0].offset < 1, 'the small icon is centered');
    assert.deepEqual(icons.map((icon: {spin: string}) => icon.spin !== 'none'), [false, false, false, true, false]);
    assert.ok(icons[1].path && icons[2].path && icons[1].path !== icons[2].path, 'Refresh and Reset are distinct glyphs');
    await motion('reduce');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('button[aria-label="Loading"] svg')).animationName`), 'none', 'the loading icon respects reduced motion');
  });
});

// An unchecked box remains visible, and the label can toggle an enabled box but not a disabled one.
test('checkboxes have a visible idle outline and respond to their labels', chrome, async t => {
  const { server } = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${server.url}design?page=checkbox`, `!!document.querySelector('[name="sample-check-off"]')`);
    const outline = await evaluate(`(() => { const box = document.querySelector('[name="sample-check-off"]'), s = getComputedStyle(box); return [s.borderTopStyle, parseFloat(s.borderTopWidth)]; })()`);
    assert.equal(outline[0], 'solid');
    assert.ok(outline[1] > 0);
    const change = (name: string) => evaluate(`(() => { const box = document.querySelector('[name="${name}"]'); box.labels[0].click(); return box.checked; })()`);
    assert.equal(await change('sample-check-off'), true);
    assert.equal(await change('sample-check-off'), false);
    assert.equal(await change('sample-check-disabled'), true);
  });
});
