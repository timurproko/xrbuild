import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { EVENTS_OPEN, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { copyPanelRuntimeModules } from './component-settings.fixture.ts';

// The Apps refresh fix keeps the highlight under a resting pointer without losing focus, scroll or the open menu.
test('Apps sidebar refresh updates a row in place without interrupting hover, focus, scroll or an open menu', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000,
}, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'sidebar-refresh' });
  const repo = path.join(workspace, 'core');
  await copyPanelRuntimeModules(repo);
  const projects = [
    ['build-showcase', 'Build showcase'], ['camera-rig', 'Camera rig'], ['desktop-preview', 'Desktop preview'],
    ['gesture-lab', 'Gesture lab'], ['lighting-sample', 'Lighting sample'], ['motion-lab', 'Motion lab'],
    ['panel-tools', 'Panel tools'], ['render-bench', 'Render bench'], ['stereo-preview', 'Stereo preview'],
    ['ui-showcase', 'UI showcase'],
  ];
  const projectFile = (id: string) => path.join(workspace, 'projects', 'unsorted', id, 'app.json');
  const writeProject = (id: string, name: string) => fs.writeFile(projectFile(id), JSON.stringify({ name, kind: 'app', entry: 'dist' }));
  for (const [id, name] of projects) {
    await fs.mkdir(path.dirname(projectFile(id)), { recursive: true });
    await writeProject(id, name);
  }
  const app = createServer({ repo, workspace, port: await freePort() });
  onTeardown(t, () => app.close());
  app.server.listen(app.port, '127.0.0.1');
  await once(app.server, 'listening');

  await withBrowser(async ({ navigate, evaluate, send }) => {
    const row = (id: string) => `document.querySelector('#projects .proj[data-id="${id}"]')`;
    const hovered = row('camera-rig'), changed = row('desktop-preview'), list = `document.querySelector('#projects .nav-list')`;
    const menu = `document.querySelector('#ctx-menu')`;
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 600, deviceScaleFactor: 1, mobile: false });
    await navigate(app.url + '?project=build-showcase', `(${EVENTS_OPEN}) && ${hovered}?.getAttribute('aria-current') === 'false'`);
    const idle = await evaluate(`(async () => {
      ${list}.scrollTop = 42;
      ${changed}.focus({ preventScroll: true });
      await new Promise(requestAnimationFrame);
      return { scroll: ${list}.scrollTop, outline: getComputedStyle(${hovered}).borderTopColor, focused: document.activeElement === ${changed} };
    })()`);
    assert.deepEqual({ scroll: idle.scroll, focused: idle.focused }, { scroll: 42, focused: true }, 'the list is scrolled and a different row has focus');
    const point = (id: string) => evaluate(`(() => {
      const box = ${row(id)}.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...await point('camera-rig') });
    const outline = await evaluate(`(async () => {
      const row = ${hovered};
      await new Promise(requestAnimationFrame);
      await Promise.allSettled(row.getAnimations().map(animation => animation.finished));
      if (!row.matches(':hover')) throw new Error('The pointer did not land on Camera rig');
      return getComputedStyle(row).borderTopColor;
    })()`);
    assert.notEqual(outline, idle.outline, 'the rested pointer visibly highlights Camera rig');

    const refresh = async (label: string) => {
      await evaluate(`new Promise(started => {
        const original = ${hovered}, edited = ${changed}, port = ${list}, focus = document.activeElement;
        const originalScroll = port.scrollTop;
        const start = performance.now();
        let arrivedAt;
        const frames = [];
        window.sidebarSamples = new Promise(finish => {
          function frame(now) {
            const current = ${hovered}, updated = ${changed};
            if (updated?.querySelector('.name').textContent === ${JSON.stringify(label)}) arrivedAt ??= now;
            const color = current ? getComputedStyle(current).borderTopColor : null;
            frames.push({ color, hover: current?.matches(':hover') ?? false, original: original === current,
              edited: edited === updated, scroll: ${list} === port && port.scrollTop === originalScroll,
              focus: document.activeElement === focus });
            started();
            if ((arrivedAt !== undefined && now - arrivedAt >= 250) || now - start > 7000) finish({ arrived: arrivedAt !== undefined, frames });
            else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        });
      })`);
      await writeProject('desktop-preview', label);
      app.hub.send('projects-changed', {});
      const { arrived, frames } = await evaluate('window.sidebarSamples') as {
        arrived: boolean; frames: { color: string | null; hover: boolean; original: boolean; edited: boolean; scroll: boolean; focus: boolean }[];
      };
      assert.equal(arrived, true, `${label} appears after the project refresh`);
      const interrupted = frames.filter(frame => !frame.hover || frame.color !== outline);
      assert.equal(interrupted.length, 0, `hover changes on ${interrupted.length}/${frames.length} frames; first interruption: ${JSON.stringify(interrupted[0])}`);
      assert.ok(frames.every(frame => frame.original && frame.edited), 'both project rows remain mounted as the edited title changes');
      assert.ok(frames.every(frame => frame.scroll && frame.focus), 'the list keeps scroll position and keyboard focus on every frame');
    };
    await refresh('Desktop review');

    // Opening the menu on the next row leaves the hover target unobstructed when the pointer returns.
    const menuPoint = await point('gesture-lab');
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, button: 'right', clickCount: 1, ...menuPoint });
    }
    assert.deepEqual(await evaluate(`[${menu}.hidden, ${menu}.dataset.project, ${menu}.contains(document.activeElement)]`), [false, 'gesture-lab', true]);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...await point('camera-rig') });
    await evaluate(`(async () => {
      await new Promise(requestAnimationFrame);
      await Promise.allSettled(${hovered}.getAnimations().map(animation => animation.finished));
    })()`);
    await refresh('Desktop release');
    assert.deepEqual(await evaluate(`[${menu}.hidden, ${menu}.dataset.project, ${menu}.contains(document.activeElement)]`), [false, 'gesture-lab', true]);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await evaluate(`${menu}.hidden`), true, 'the retained menu still responds to the keyboard');
  });
});
