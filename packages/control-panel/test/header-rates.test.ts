import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { IDLE_RATE, headerRateText } from '../ui/features/apps/header-rates.js';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Settings and Plugins share the Apps markup but hide its dock through page-specific CSS.
const visibleRates = `[...document.querySelectorAll('header .stats-dock .stat')].filter(chip => chip.checkVisibility())`;
// Include separate computed font properties: Chromium can return an empty shorthand when font features are set.
const measure = `(()=>(${visibleRates}).map(c=>{
  const value=c.querySelector('b'),unit=c.querySelector('small'),s=getComputedStyle(c),v=getComputedStyle(value),u=getComputedStyle(unit),r=c.getBoundingClientRect();
  const font=x=>({family:x.fontFamily,size:x.fontSize,weight:x.fontWeight,lineHeight:x.lineHeight,style:x.fontStyle,variant:x.fontVariantNumeric,letterSpacing:x.letterSpacing});
  return {text:value.textContent,codePoints:[...value.textContent].map(c=>c.codePointAt(0)),tag:value.tagName,unit:unit.textContent,valueColor:v.color,unitColor:u.color,width:r.width,height:r.height,padding:s.padding,gap:s.gap,borderRadius:s.borderRadius,font:font(s),valueFont:font(v),unitFont:font(u)};
}))()`;

test('header rates show -- with no rate and live rates in whole fps', () => {
  // Intent, as requested: with no rate the header badges read --, like every number the debug widgets do not have.
  assert.equal(IDLE_RATE, '--');
  for (const value of [null, undefined, NaN, Infinity]) assert.equal(headerRateText(value), IDLE_RATE);
  // Intent, as requested: render and hand rates both read as whole numbers, 60 rather than 60.0.
  assert.equal(headerRateText(59.94), '60');
  assert.equal(headerRateText(28.2), '28');
  assert.equal(headerRateText(0), '0');
});

test('Apps and Hands idle header widgets have exactly equal computed size, spacing, fonts and placeholder text', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'header-rates' }), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/fixture');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Rates fixture', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<p>Fixture</p>');
  const panel = createServer({ repo: REPO, workspace, port: await freePort(), developerMode: true });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    for (const theme of ['light', 'dark']) {
      await navigate(panel.url, `(${visibleRates}).length===2`);
      await evaluate(`window.xrbTheme.set(${JSON.stringify(theme)});document.fonts.ready`);
      const apps = await evaluate(measure);
      const tip = `document.querySelector('header .stats-dock [data-stat="page"]').dataset.tooltip`;
      // Intent, as requested: the render rate's tooltip reads Rendering; Hands adds its frame time on a second line.
      assert.equal(await evaluate(tip), 'Rendering');
      await navigate(new URL('/hands/', panel.url).href, `!!document.querySelector('#hands-tracking-fps') && document.body.dataset.handsView==='ready'`);
      await evaluate(`window.xrbTheme.set(${JSON.stringify(theme)});document.fonts.ready`);
      const hands = await evaluate(measure);
      assert.equal((await evaluate(tip)).split('\n')[0], 'Rendering');
      assert.deepEqual(hands, apps, `${theme}: exact computed equality, not approximate styling`);
      assert.deepEqual(hands.map((v: any) => [v.text, v.codePoints, v.tag, v.unit]), [[IDLE_RATE, [...IDLE_RATE].map(c => c.codePointAt(0)), 'B', 'fps'], [IDLE_RATE, [...IDLE_RATE].map(c => c.codePointAt(0)), 'B', 'fps']]);
      // Intent, as requested: an idle -- is drawn in the same color as the fps text beside it.
      assert.deepEqual(hands.map((v: any) => v.valueColor === v.unitColor), [true, true], `${theme}: idle -- in the unit's color`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('header .stats-dock .stat')].map(c=>[c.querySelector('.stat-icon svg')?.getAttribute('viewBox'),getComputedStyle(c.querySelector('.stat-icon')).color===getComputedStyle(c.querySelector('small')).color])`), [['0 0 16 16', true], ['0 0 16 16', true]], 'both badges carry an icon in the unit grey');
      assert.deepEqual(await evaluate(`import('/features/apps/header-rates.js').then(({mountHeaderRates})=>{const dock=document.querySelector('#hands-stats'),before=[...dock.children];mountHeaderRates(dock);return before.map((c,i)=>c===dock.children[i]);})`), [true, true], 'ordinary updates preserve chip nodes and hover state');
    }
    for (const page of ['/plugins/', '/settings/', '/debug/', '/calibration/', '/design']) {
      await navigate(new URL(page, panel.url).href, `document.readyState==='complete'`, { loading: true });
      assert.equal(await evaluate(`(${visibleRates}).length`), 0, `${page}: no visible header rates`);
    }
  });
});
