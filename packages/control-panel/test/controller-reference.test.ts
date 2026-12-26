import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { buildPrerequisiteResources } from '../src/prerequisite-resources.ts';

const read = async (name: string) => (await fs.readFile(new URL('../ui/'+name, import.meta.url),'utf8')).replace(/\r\n/g,'\n').replace('/shared/controller-reference-derived.svg','/controller-reference-derived.svg');
const approved = {
  'shared/controller-reference-derived.svg': '913456c72fa6a18fea185811bc7bdf77346921cc570b15426d5d72c14cf8b572',
  'shared/controller-reference-attribution.txt': 'aa2c630597457e0448311a7f6a797a978ada78bc4354fb183b476ef2baf5b43a',
  'shared/controller-art.js': '5258984c14a99a1e3efad86e21ddc2b25f59fee016b1c93b59c3993ff4de2cd9',
};

test('controller adaptation matches the owner-approved snapshot and factual restricted-use notice', async () => {
  const policy = await fs.readFile(new URL('../../../docs/confidentiality.md',import.meta.url),'utf8');
  for(const [name,hash] of Object.entries(approved)) {
    assert.equal(createHash('sha256').update(await read(name)).digest('hex'),hash);
    assert.ok(policy.includes(name)&&policy.includes(hash));
  }
  const notice = await read('shared/controller-reference-attribution.txt');
  assert.match(notice,/source-derived adaptation, not an independently drawn original/);
  assert.match(notice,/trademarks belong to their original owner/);
  assert.match(notice,/Other uses, including merchandise, are not permitted/);
  assert.match(notice,/explicitly approved.*2026-12-11/);
});

test('both reference hands retain 53 paths and continuous handles without the requested decorations', async () => {
  const svg = await read('shared/controller-reference-derived.svg');
  const removed = new Set([9,10,22,23,34,35,47,48,50,51,52,53,54,55,56]);
  const paths = [...new Set([...svg.matchAll(/data-reference-path="(\d+)"/g)].map(m=>Number(m[1])))].sort((a,b)=>a-b);
  assert.deepEqual(paths,Array.from({length:68},(_,i)=>i).filter(i=>!removed.has(i)));
  assert.equal((svg.match(/data-controller-hand=/g)??[]).length,2);
  assert.equal((svg.match(/data-reference-outline=/g)??[]).length,2);
  assert.ok(paths.includes(3)&&paths.includes(28),'original continuous handle contours remain');
  assert.doesNotMatch(svg,/<(?:script|image|foreignObject|text)\b|\bon\w+=|(?:href|src)\s*=/i);
  assert.doesNotMatch(svg,/LOCAL UNCOMMITTED PREVIEW/);
});

test('controller reference assets stay out of customer prerequisite payloads', async () => {
  const resources = await buildPrerequisiteResources();
  for(const [name,text] of Object.entries(resources.files)) {
    assert.doesNotMatch(name,/controller-reference/);
    assert.doesNotMatch(text,/controller-reference-derived\.svg|controller-reference-attribution\.txt/);
  }
});

test('the actual loader renders distinct hands, stable input aliases and independent clip references', { skip: !process.env.XRB_TEST_BROWSER, timeout:BROWSER_STARTUP_MS + 30000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({navigate,evaluate}) => {
    await navigate(f.server.url,`!!document.querySelector('#detail')`);
    const result = await evaluate(`(async()=>{const {controllerArtSvg,controllerAnchors,ART_WIDTH,ART_HEIGHT}=await import('/shared/controller-art.js');const root=document.createElement('div');root.innerHTML=controllerArtSvg('left')+controllerArtSvg('right')+controllerArtSvg('left');const diagrams=[...root.querySelectorAll('svg')];return {views:diagrams.map(s=>s.getAttribute('viewBox')),ids:[...root.querySelectorAll('[id]')].map(e=>e.id),clips:[...root.querySelectorAll('[clip-path]')].every(e=>{const id=e.getAttribute('clip-path').slice(5,-1);return !!e.closest('svg').querySelector('[id="'+id+'"]');}),inputs:diagrams.slice(0,2).map(s=>[...new Set([...s.querySelectorAll('[data-input]')].flatMap(e=>[e.dataset.input,...(e.dataset.inputAliases??'').split(' ').filter(Boolean)]))].sort()),anchors:['left','right'].every(hand=>Object.values(controllerAnchors(hand)).every(p=>p.x>=0&&p.x<=ART_WIDTH&&p.y>=0&&p.y<=ART_HEIGHT))};})()`);
    assert.deepEqual(result.views,['42 40 342 480','419 40 342 480','42 40 342 480']);
    assert.equal(new Set(result.ids).size,result.ids.length);assert.equal(result.clips,true);assert.equal(result.anchors,true);
    for(const [index,hand] of ['left','right'].entries()) assert.deepEqual(result.inputs[index],['stick-vertical','stick-horizontal','stick-press','face-upper','face-lower',hand==='left'?'menu':'system','trigger','squeeze'].map(slot=>hand+'.'+slot).sort());
  });
});

// Intent: the Settings and Run tab controller drawing marks each input in its group's colour. A design-system class rename
// once left this drawing on its old class names, and every input drew in the outline's colour instead.
test('every input on the drawing takes its group colour from the design-system tokens', { skip: !process.env.XRB_TEST_BROWSER, timeout:BROWSER_STARTUP_MS + 30000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({navigate,evaluate}) => {
    await navigate(f.server.url,`!!document.querySelector('#detail')`);
    const drawn = await evaluate(`(async()=>{const {controllerArtSvg}=await import('/shared/controller-art.js');const root=document.body.appendChild(document.createElement('div'));root.innerHTML=controllerArtSvg('left')+controllerArtSvg('right');const token=group=>{const probe=root.appendChild(document.createElement('span'));probe.style.color='var(--ds-input-'+group+')';const colour=getComputedStyle(probe).color;probe.remove();return colour;};return {outline:getComputedStyle(root.querySelector('[data-reference-outline] path')).stroke,inputs:[...root.querySelectorAll('[data-input]')].map(e=>({input:e.dataset.input,group:e.dataset.group,token:token(e.dataset.group),strokes:[...e.querySelectorAll('path')].map(p=>getComputedStyle(p).stroke)}))};})()`);
    assert.deepEqual([...new Set(drawn.inputs.map((i: {group:string})=>i.group))].sort(),['face','grip','stick','system','trigger']);
    for(const {input,token,strokes} of drawn.inputs) {
      assert.notEqual(token,drawn.outline,`${input}: its group colour differs from the outline`);
      assert.ok(strokes.length>0,`${input} draws a mark`);
      assert.deepEqual(strokes,strokes.map(()=>token),`${input} is drawn in its group colour`);
    }
  });
});
