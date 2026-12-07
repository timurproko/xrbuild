import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { IDLE_RATE, headerRateText } from '../ui/header-rates.js';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser } from './browser-fixture.ts';

// Include separate computed font properties: Chromium can return an empty shorthand when font features are set.
const measure = `(()=>[...document.querySelectorAll('header .stats-dock:not([hidden]) .stat')].map(c=>{
  const value=c.querySelector('b'),unit=c.querySelector('small'),s=getComputedStyle(c),v=getComputedStyle(value),u=getComputedStyle(unit),r=c.getBoundingClientRect();
  const font=x=>({family:x.fontFamily,size:x.fontSize,weight:x.fontWeight,lineHeight:x.lineHeight,style:x.fontStyle,variant:x.fontVariantNumeric,letterSpacing:x.letterSpacing});
  return {text:value.textContent,codePoints:[...value.textContent].map(c=>c.codePointAt(0)),tag:value.tagName,unit:unit.textContent,width:r.width,height:r.height,padding:s.padding,gap:s.gap,borderRadius:s.borderRadius,font:font(s),valueFont:font(v),unitFont:font(u)};
}))()`;

test('all header rate formatting uses the Apps en dash, while live numeric precision is preserved', () => {
  assert.equal(IDLE_RATE, '–');
  for (const value of [null, undefined, NaN, Infinity]) assert.equal(headerRateText(value), IDLE_RATE);
  assert.equal(headerRateText(59.94), '59.9');
  assert.equal(headerRateText(89.8, 0), '90');
  assert.equal(headerRateText(0), '0.0');
});

test('Apps and Hands idle header widgets have exactly equal computed size, spacing, fonts and placeholder text', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'header-rates-')), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/fixture');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Rates fixture', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<p>Fixture</p>');
  const panel = createServer({ repo: REPO, workspace, port: await freePort(), developerMode: true });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  t.after(async () => { await panel.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
    for (const theme of ['light', 'dark']) {
      await navigate(panel.url, `document.querySelectorAll('header .stats-dock .stat b').length===2`);
      await evaluate(`window.xrbTheme.set(${JSON.stringify(theme)});document.fonts.ready`);
      const apps = await evaluate(measure);
      await navigate(new URL('/hands/', panel.url).href, `!!document.querySelector('#hands-tracking-fps') && document.body.dataset.handsView==='ready'`);
      await evaluate(`window.xrbTheme.set(${JSON.stringify(theme)});document.fonts.ready`);
      const hands = await evaluate(measure);
      assert.deepEqual(hands, apps, `${theme}: exact computed equality, not approximate styling`);
      assert.deepEqual(hands.map((v: any) => [v.text, v.codePoints, v.tag, v.unit]), [['–', [0x2013], 'B', 'fps'], ['–', [0x2013], 'B', 'Hz']]);
      assert.deepEqual(await evaluate(`import('/header-rates.js').then(({mountHeaderRates})=>{const dock=document.querySelector('#hands-stats'),before=[...dock.children];mountHeaderRates(dock);return before.map((c,i)=>c===dock.children[i]);})`), [true, true], 'ordinary updates preserve chip nodes and hover state');
    }
    for (const page of ['/plugins/', '/settings/', '/debug/', '/calibration/', '/design']) {
      await navigate(new URL(page, panel.url).href, `document.readyState==='complete'`, { loading: true });
      assert.equal(await evaluate(`document.querySelectorAll('header .stats-dock:not([hidden]) .stat').length`), 0, `${page}: no header rates to restyle`);
    }
  });
});
