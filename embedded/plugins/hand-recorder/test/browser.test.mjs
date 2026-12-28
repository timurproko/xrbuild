import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { RecordingLibrary } from '../library.mjs';
import { validateRecording, rawJSON } from '../format.mjs';
import { panelFixture } from './panel-fixture.mjs';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const ready = !!process.env.XRB_TEST_BROWSER && !!process.env.XRB_PLUGIN_API;

test('real library UI: empty/list, singular selection, actual name editor, persistent range, named confirmation and unavailable Play', { skip: !ready, timeout: 90000 }, async t => {
  const base = process.env.XRB_TEST_ROOT; if (!base) throw new Error('Tests require XRB_TEST_ROOT');
  await fs.mkdir(base, { recursive: true });
  const { temporaryDirectory, onTeardown } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
  const home = await temporaryDirectory(t, { prefix: 'recorder-ui' });
  const library = new RecordingLibrary(home), server = await panelFixture(home);
  onTeardown(t, () => server.close());
  // XR2-739: the owner fixture must be discovery-ready before Chrome starts its first Hands reads.
  const ping = await fetch(`${server.base}/api/ping`);
  assert.equal(ping.status, 200);
  assert.equal((await ping.json()).ready, true, 'the first discovery finished before the fixture opened the panel');
  const { withBrowser } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing')).href);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async expression => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await pause(40); } assert.fail(`Timed out: ${expression}`); };
    await navigate(server.base + '/hands/', '!!document.xrbConsole');
    await wait('!!document.querySelector("[data-console-item=plugin-bundled-hand-recorder-recordings]")');
    await evaluate('document.querySelector("[data-console-item=plugin-bundled-hand-recorder-recordings]").click()');
    assert.equal(await evaluate('document.querySelector(".hand-recorder-library .empty-note").textContent'), 'No recordings yet.');
    assert.equal(await evaluate('document.querySelector(".recorder-record").disabled'), true);
    assert.equal(await evaluate('document.querySelector(".recorder-record").onclick'), null);
    assert.deepEqual(await evaluate('(()=>{const b=document.querySelector(".recorder-record");return [b.dataset.tooltip,b.getAttribute("title"),b.getAttribute("aria-label")]})()'), ['Record', null, 'Record'], 'disabled Record has the one-word shared tooltip');
    assert.equal(await evaluate('document.body.innerText.includes("Raw capture is delivered separately")'), false);
    assert.equal(await evaluate('document.querySelector(".recorder-play,.recorder-stop,.recorder-track,.recorder-time")'), null, 'empty library renders no transport');
    const emptyCenter = await evaluate('(()=>{const r=document.querySelector(".hand-recorder-library .empty-note").getBoundingClientRect();return r.y+r.height/2})()');
    await evaluate('document.querySelector("[data-console-item=log]").click();document.querySelector("#log-clear").click()');
    await wait('!document.querySelector("#log-empty").hidden');
    const logsCenter = await evaluate('(()=>{const r=document.querySelector("#log-empty").getBoundingClientRect();return r.y+r.height/2})()');
    assert.ok(Math.abs(emptyCenter - logsCenter) < 1, 'empty Recordings aligns with standard empty Logs');
    await evaluate('document.querySelector("[data-console-item=plugin-bundled-hand-recorder-recordings]").click()');
    await assert.rejects(fs.stat(library.root), { code: 'ENOENT' });
    const ids = [randomUUID(), randomUUID()];
    for (const [index, id] of ids.entries()) {
      await library.ensure(true);
      const frame = { type: 2, version: 2, seq: 4, hostTimeMs: 120, captureTimeMs: 110, trackingHz: 60, capabilities: { pinch: false, grab: false, palm: false }, hands: [] };
      const document = validateRecording({ kind: 'xrbuild-hand-session', version: 2, id, source: { owner: 'workspace:example', id: 'native' }, sessionId: 'synthetic', epoch: 'synthetic', frameSpace: 'panel-metres', axes: 'x-right,y-up,z-viewer', processing: 'provider-published', globalAdjustmentsApplied: false, clockDomain: 'windows-qpc-ms', samples: [{ sequence: 1, captureTimeMs: 110, publishTimeMs: 120, frame }] });
      await fs.writeFile(library.paths(id).raw, rawJSON(document));
      await library.commit({ version: 1, id, name: `Synthetic example ${index + 1}`, duration: 24, in: 0, out: 24, createdUtc: `2026-01-0${index + 1}T00:00:00Z` });
    }
    const raw = await fs.readFile(library.paths(ids[0]).raw);
    await wait('document.querySelectorAll(".recorder-row").length===2');
    // Asked for: a take is one line like a Builds item, its name followed by the range and kinds joined by dots.
    const line = await evaluate(`(() => {
      const row=document.querySelector('[data-id="${ids[0]}"]'), name=row.querySelector('.recorder-name-text').getBoundingClientRect(), detail=row.querySelector('.recorder-detail');
      const d=detail.getBoundingClientRect(), center=r=>r.y+r.height/2;
      return { name:row.querySelector('.recorder-name').textContent, detail:detail.textContent, after:d.left>=name.right, centred:Math.abs(center(d)-center(name))<1, height:row.getBoundingClientRect().height };
    })()`);
    assert.deepEqual([line.name, line.after, line.centred], ['Synthetic example 1', true, true], 'name and detail share one line');
    assert.match(line.detail, /^ · 00:00 – 00:24 of 00:24/);
    // Asked for: rename and delete sit on each take's right, as on a Builds item, named by their tooltips.
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-id="${ids[0]}"] .recorder-actions button')).map(b=>[b.dataset.tooltip,b.getAttribute('aria-label')])`), [['Rename', 'Rename Synthetic example 1'], ['Delete', 'Delete Synthetic example 1']]);
    await evaluate(`window.__beforeWriteFetch=window.fetch;window.__delayRename=true;window.__heldWrites=0;window.__racedReads=0;
      window.fetch=async(input,init)=>{
        const route=new URL(input,location.href).pathname;
        if(route.endsWith('/panel-extensions/bundled%3Ahand-recorder/state')&&window.__heldWrites)window.__racedReads++;
        const response=await window.__beforeWriteFetch(input,init);
        if(route.endsWith('/panel-extensions/bundled%3Ahand-recorder/rename')&&init?.method==='POST'&&window.__delayRename){window.__delayRename=false;window.__heldWrites++;await new Promise(r=>setTimeout(r,1100));window.__heldWrites--;}
        return response;
      };`);
    for (const id of ids) await evaluate(`document.querySelector('[data-id="${id}"] .recorder-name').click()`);
    assert.equal(await evaluate('document.querySelectorAll(".recorder-row[data-selected=true]").length'), 1);
    await evaluate(`document.querySelector('[data-id="${ids[0]}"] .recorder-name').dispatchEvent(new MouseEvent('click',{bubbles:true,ctrlKey:true,shiftKey:true}));document.querySelector('[data-id="${ids[1]}"] .recorder-name').focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    assert.equal(await evaluate('document.querySelectorAll(".recorder-row[data-selected=true]").length'), 1);
    assert.equal(await evaluate('document.querySelector(".recorder-row[data-selected=true]").dataset.id'), ids[1]);
    await evaluate('document.querySelector(".ds-console-resize").dispatchEvent(new KeyboardEvent("keydown",{key:"End",bubbles:true}))');
    assert.deepEqual(await evaluate('(()=>{const body=document.querySelector(".hand-recorder-library"),strip=document.querySelector(".hand-recorder-transport"),top=strip.getBoundingClientRect().top;body.scrollTop=body.scrollHeight;return [body.scrollHeight>body.clientHeight,strip.getBoundingClientRect().top===top]})()'), [true, true]);
    // Asked for: playback sits in the drawer header to save space, and the header keeps the height every tab's has.
    const header = () => evaluate('Math.round(document.querySelector(".ds-console > .ds-tab-toolbar").getBoundingClientRect().height)');
    assert.equal(await evaluate('!!document.querySelector(".hand-recorder-transport").closest(".ds-console > .ds-tab-toolbar")'), true);
    const recordingsHeader = await header();
    await evaluate('document.querySelector("[data-console-item=log]").click()');
    assert.equal(recordingsHeader, await header(), 'the Recordings header with playback is as tall as the Logs header');
    await evaluate('document.querySelector("[data-console-item=plugin-bundled-hand-recorder-recordings]").click()');
    await evaluate('document.querySelector(".ds-console-resize").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
    await evaluate(`document.querySelector('[data-id="${ids[0]}"] .recorder-name').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:150,clientY:180}))`);
    await evaluate('document.querySelector(".recorder-menu button").click()');
    assert.equal(await evaluate('!!document.querySelector(".ds-name-editor input[data-name-input]")'), true);
    await evaluate('document.querySelector("[data-name-input]").value="Renamed synthetic example";document.querySelector("[data-name-apply]").click()');
    await wait('Array.from(document.querySelectorAll(".recorder-name")).some(e=>e.textContent==="Renamed synthetic example")');
    assert.equal(await evaluate('window.__delayRename'), false);
    assert.equal(await evaluate('window.__racedReads'), 0, 'background inventory cannot race an owned write awaiting its response');
    await evaluate('window.fetch=window.__beforeWriteFetch');
    const openEditor = async () => {
      await wait('!document.querySelector(".recorder-in").disabled');
      await evaluate(`document.querySelector('[data-id="${ids[0]}"] .recorder-rename').click()`);
    };
    await openEditor();
    assert.deepEqual(await evaluate('(()=>{const i=document.querySelector("[data-name-input]");return [i.selectionStart,i.selectionEnd]})()'), [0, 'Renamed synthetic example'.length]);
    // Asked for: no giant rename input; the field takes the name's place on the take's line.
    assert.deepEqual(await evaluate(`(() => {
      const row=document.querySelector('[data-id="${ids[0]}"]'), input=row.querySelector('[data-name-input]').getBoundingClientRect(), d=row.querySelector('.recorder-detail').getBoundingClientRect(), center=r=>r.y+r.height/2;
      return [row.getBoundingClientRect().height, d.left>=input.right, Math.abs(center(d)-center(input))<1];
    })()`), [line.height, true, true], 'the rename field keeps the row one line tall');
    await evaluate('document.querySelector("[data-name-input]").value="Cancel this";document.querySelector("[data-name-input]").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
    assert.equal((await library.entry(ids[0])).name, 'Renamed synthetic example');
    await openEditor();
    await evaluate('document.querySelector("[data-name-input]").value="  ";document.querySelector("[data-name-input]").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}))');
    assert.equal((await library.entry(ids[0])).name, 'Renamed synthetic example');
    await openEditor();
    await evaluate('document.querySelector("[data-name-input]").value="Enter example";document.querySelector("[data-name-input]").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}))');
    await wait('Array.from(document.querySelectorAll(".recorder-name")).some(e=>e.textContent==="Enter example")');
    await openEditor();
    await evaluate('document.querySelector("[data-name-input]").value="Renamed synthetic example";document.querySelector("[data-name-input]").blur()');
    await wait('Array.from(document.querySelectorAll(".recorder-name")).some(e=>e.textContent==="Renamed synthetic example")');
    // Fence the preceding rename, then observe actual range-write acknowledgements. Repeatedly
    // opening metadata while its atomic replacement is pending can make Windows rename fail EPERM.
    await wait('!document.querySelector(".recorder-in").disabled');
    await evaluate(`window.__rangeWrites=[];window.__beforeRangeFetch=window.fetch;
      window.fetch=async(input,init)=>{
        const route=new URL(input,location.href).pathname;
        if(!route.endsWith('/panel-extensions/bundled%3Ahand-recorder/range')||init?.method!=='POST')return window.__beforeRangeFetch(input,init);
        const write={body:JSON.parse(init.body),status:null,result:null};window.__rangeWrites.push(write);
        const response=await window.__beforeRangeFetch(input,init);write.result=await response.clone().json();write.status=response.status;return response;
      };`);
    const rangeCommitted = async (count, expected) => {
      for (let i = 0; i < 100; i++) {
        const saved = await evaluate('({writes:window.__rangeWrites,ready:!document.querySelector(".recorder-in").disabled})');
        if (saved.writes.length >= count && saved.writes[count - 1].status !== null && saved.ready) {
          assert.equal(saved.writes.length, count, 'one commit per completed range edit');
          const write = saved.writes[count - 1];
          assert.equal(write.status, 200, JSON.stringify(write.result));
          assert.equal(write.body.id, ids[0]);
          for (const [side, value] of Object.entries(expected)) {
            assert.equal(write.body[side], value, 'the released draft reaches the real save request');
            assert.equal(write.result[side], value, 'the server acknowledges the committed value');
          }
          return;
        }
        await pause(40);
      }
      assert.fail('Range commit did not acknowledge and refresh');
    };
    // At In, the same x-coordinate can select the trim mark or scrub the playhead.
    const track = await evaluate(`(() => {
      const marker=document.querySelector('.recorder-in-marker'), label=marker.firstElementChild.getBoundingClientRect();
      const slider=document.querySelector('.recorder-position').getBoundingClientRect(), tick=getComputedStyle(marker,'::before');
      const x=label.x+label.width/2, y=label.y+label.height/2, middle=slider.y+slider.height/2;
      return {x,y,distance:(slider.width-16)/4, center:marker.getBoundingClientRect().y+parseFloat(tick.top)+parseFloat(tick.height)/2,
        middle, seek:document.elementFromPoint(x,middle)?.getAttribute('aria-label'), trim:document.elementFromPoint(x,y)?.textContent};
    })()`);
    assert.equal(track.center, track.middle);assert.equal(track.seek,'Position');assert.equal(track.trim,'In');
    const seekPosition = async condition => wait(`fetch('/api/panel-extensions/bundled%3Ahand-recorder/state').then(r=>r.json()).then(s=>${condition})`);
    await evaluate(`window.__beforeSeekFetch=window.fetch;window.__holdSeek=true;
      window.fetch=async (input,init)=>{
        const response=await window.__beforeSeekFetch(input,init);
        if(window.__holdSeek&&String(input).endsWith('/seek')&&init?.method==='POST'){
          window.__holdSeek=false;await new Promise(resolve=>window.__releaseSeek=resolve);
        }
        return response;
      };`);
    await send('Input.dispatchMouseEvent', { type:'mousePressed', x:track.x, y:track.middle, button:'left', clickCount:1 });
    await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:track.x+track.distance, y:track.middle, button:'left', buttons:1 });
    await send('Input.dispatchMouseEvent', { type:'mouseReleased', x:track.x+track.distance, y:track.middle, button:'left', clickCount:1 });
    await seekPosition('s.playback.positionMs>5000&&s.playback.positionMs<7000');
    await wait('typeof window.__releaseSeek==="function"');
    const pendingPosition = await evaluate('Number(document.querySelector(".recorder-position").value)');
    assert.ok(pendingPosition > 5 && pendingPosition < 7, `the thumb keeps the released pointer position while the seek response is held; got ${pendingPosition}`);
    await evaluate('document.querySelector(".recorder-position").focus()');
    for (const [key, windowsVirtualKeyCode, positionMs] of [['Home',36,0],['ArrowRight',39,10],['Home',36,0]]) {
      await send('Input.dispatchKeyEvent', { type:'keyDown', key, code:key, windowsVirtualKeyCode });
      await send('Input.dispatchKeyEvent', { type:'keyUp', key, code:key, windowsVirtualKeyCode });
      await seekPosition(`s.playback.positionMs===${positionMs}`);
    }
    await evaluate('window.__releaseSeek();window.fetch=window.__beforeSeekFetch');
    assert.deepEqual(await evaluate('window.__rangeWrites'), [], 'seeking with pointer and keyboard does not change trim');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: track.x, y: track.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: track.x + track.distance, y: track.y, button: 'left', buttons: 1 });
    const draftIn = await evaluate('Number(document.querySelector(".recorder-in").value)');
    assert.ok(draftIn > 5 && draftIn < 7, `pointer moved In to ${draftIn}`);
    await pause(1600);
    assert.equal(await evaluate('Number(document.querySelector(".recorder-in").value)'), draftIn, 'polling preserves the held draft');
    assert.equal((await library.entry(ids[0])).in, 0, 'a held drag is not saved before release');
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: track.x + track.distance, y: track.y, button: 'left', clickCount: 1 });
    await rangeCommitted(1, { in: draftIn });
    assert.equal((await library.entry(ids[0])).in, draftIn, 'release commits the held value');
    await wait('!document.querySelector(".recorder-in").disabled');
    await evaluate('(()=>{const input=document.querySelector(".recorder-in");input.value="2";input.dispatchEvent(new Event("change"))})()');
    await rangeCommitted(2, { in: 2 });
    assert.equal((await library.entry(ids[0])).in, 2);
    await wait('!document.querySelector(".recorder-in").disabled');
    await evaluate('document.querySelector(".recorder-out").focus()');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
    await rangeCommitted(3, { out: 23.99 });
    assert.equal((await library.entry(ids[0])).out, 23.99);
    await evaluate('window.fetch=window.__beforeRangeFetch');
    assert.deepEqual(await fs.readFile(library.paths(ids[0]).raw), raw);
    const deleteButton = id => `document.querySelector('[data-id="${id}"] .recorder-delete')`;
    await wait(`!${deleteButton(ids[0])}.disabled`);
    await evaluate(`${deleteButton(ids[0])}.click()`);
    // The standard confirmation's shared frame adds an icon-only corner Close; the question, name and choices stay exact.
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("dialog.ask h3,dialog.ask p,dialog.ask button:not(.ds-dialog-close)")).map(e=>e.textContent)'), ['Delete recording?', 'Renamed synthetic example', 'Cancel', 'Delete']);
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("dialog.ask .ds-dialog-close")).map(e=>[e.getAttribute("aria-label"),e.textContent])'), [['Close', '']]);
    await evaluate('Array.from(document.querySelectorAll("dialog.ask button")).find(b=>b.textContent==="Cancel").click()');
    assert.equal((await library.list()).length, 2);
    await evaluate(`${deleteButton(ids[0])}.click();document.querySelector("dialog.ask button.danger-solid").click()`);
    await wait('document.querySelectorAll(".recorder-row").length===1');
    assert.equal((await library.list())[0].id, ids[1]);
    assert.equal(await evaluate('document.querySelectorAll(".hand-recorder-transport").length'), 1);
    assert.equal(await evaluate('document.querySelector(".recorder-play").disabled'), true);
    // Asked for: Play and Stop are icon buttons in the run-control style, so their names come from tooltips.
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".recorder-play,.recorder-stop")).map(b=>[b.dataset.tooltip,b.getAttribute("aria-label"),b.textContent.trim(),!!b.closest(".ds-run-control")])'), [['Play', 'Play', '', true], ['Stop', 'Stop', '', true]]);
    const rowState = () => evaluate(`(() => {
      const row=document.querySelector('.recorder-row'), name=row.querySelector('.recorder-name'), r=name.getBoundingClientRect();
      return { x:r.x+6, y:r.y+r.height/2, row:getComputedStyle(row).backgroundColor, title:getComputedStyle(name).backgroundColor,
        buttons:Array.from(row.querySelectorAll('.recorder-actions button')).map(b=>getComputedStyle(b).opacity), editing:!!row.querySelector('input') };
    })()`);
    await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:1, y:1 });
    await wait(`Array.from(document.querySelectorAll('.recorder-row .recorder-actions button')).every(b=>getComputedStyle(b).opacity==='0')`);
    const rest = await rowState();
    await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:rest.x, y:rest.y });
    await wait(`Array.from(document.querySelectorAll('.recorder-row .recorder-actions button')).every(b=>getComputedStyle(b).opacity==='1')`);
    const hovered = await rowState();
    // Asked for: as on a Builds item, hovering a take only shows its buttons and leaves the row's look alone.
    assert.deepEqual([hovered.row, hovered.title, hovered.buttons, hovered.editing], [rest.row, rest.title, ['1', '1'], false]);
    await fs.writeFile(path.join(base, 'recorder-row-hover.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 800, deviceScaleFactor: 1, mobile: false });
    for (const theme of ['light', 'dark']) {
      await evaluate(`document.documentElement.dataset.theme='${theme}';document.querySelector('.recorder-name').dispatchEvent(new MouseEvent('click',{bubbles:true,ctrlKey:true,shiftKey:true}))`);
      assert.equal(await evaluate('document.querySelectorAll(".recorder-row[data-selected=true]").length'), 1);
      assert.equal(await evaluate('document.querySelector(".hand-recorder-transport").getBoundingClientRect().right<=document.querySelector(".ds-console .ds-tab-toolbar-end").getBoundingClientRect().left'), true, 'the header playback stops short of the toolbar actions');
      await fs.writeFile(path.join(base, `recorder-library-${theme}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    }
    assert.equal(await evaluate('document.querySelector(".ds-toast[data-toast-id=hand-recorder-error]")?.textContent??null'), null, 'preceding library operations must not leave a recorder error');
    await evaluate(`window.__actualFetch=window.fetch;window.__recorderPolls=0;window.__offline=true;window.__storageError=false;window.__actionError=false;window.__actionCalls=0;
      window.fetch=async(input,init)=>{
        const route=new URL(input,location.href).pathname;
        if(route.endsWith('/panel-extensions/bundled%3Ahand-recorder/state')){
          window.__recorderPolls++;
          if(window.__offline)throw new TypeError('Failed to fetch');
          if(window.__storageError)return new Response(JSON.stringify({error:'Example library error'}),{status:409,headers:{'content-type':'application/json'}});
        }
        if(route.endsWith('/panel-extensions/bundled%3Ahand-recorder/range')&&window.__actionError){window.__actionCalls++;return new Response(JSON.stringify({error:'Example range conflict'}),{status:409,headers:{'content-type':'application/json'}});}
        return window.__actualFetch(input,init);
      };`);
    await pause(3300);
    assert.ok(await evaluate('window.__recorderPolls>0&&window.__recorderPolls<=2'), 'unreachable polling backs off instead of fetching every interval');
    assert.equal(await evaluate('document.querySelector(".ds-toast[data-toast-id=hand-recorder-error]")?.textContent??null'), null, 'unavailable transport is not a recorder error');
    const stoppedAt = await evaluate('window.__recorderPolls');
    for (const flag of ['xrbPanelRestarting', 'xrbSessionClosed']) {
      await evaluate(`document.xrbPanelRestarting=false;document.xrbSessionClosed=false;document[${JSON.stringify(flag)}]=true`);
      await pause(3100);
      assert.equal(await evaluate('window.__recorderPolls'), stoppedAt, `${flag} pauses a mounted recorder across four normal intervals`);
      assert.equal(await evaluate('!!document.querySelector(".ds-toast[data-toast-id=hand-recorder-error]")'), false, `${flag} produces zero toasts`);
    }
    await evaluate('window.__offline=false;document.xrbPanelRestarting=false;document.xrbSessionClosed=false');
    await wait(`window.__recorderPolls>${stoppedAt}`);
    await evaluate('window.__storageError=true');
    await wait('!!document.querySelector(".ds-toast[data-toast-id=hand-recorder-error]")');
    assert.match(await evaluate('document.querySelector(".ds-toast[data-toast-id=hand-recorder-error]").textContent'), /Example library error/, 'real library failures are still reported');
    await evaluate('void(window.__errorCard=document.querySelector(".ds-toast[data-toast-id=hand-recorder-error]"))');
    await pause(2400);
    assert.equal(await evaluate('document.querySelector(".ds-toast[data-toast-id=hand-recorder-error]")===window.__errorCard'), true, 'a persistent poll error is reported once, not once per poll');
    const recoveredAt = await evaluate('window.__storageError=false;window.__recorderPolls');
    await wait(`window.__recorderPolls>${recoveredAt}`);
    await evaluate('window.__errorCard.querySelector(".ds-toast-close").click();window.__actionError=true;const i=document.querySelector(".recorder-in");i.value="3";i.dispatchEvent(new Event("change"))');
    await wait('document.querySelector(".ds-toast[data-toast-id=hand-recorder-error]")?.textContent.includes("Example range conflict")');
    await evaluate('void(window.__actionCard=document.querySelector(".ds-toast[data-toast-id=hand-recorder-error]"))');
    await pause(2400);
    assert.equal(await evaluate('document.querySelector(".ds-toast[data-toast-id=hand-recorder-error]")===window.__actionCard'), true, 'a failed reachable user action still reports once');
    assert.equal(await evaluate('window.__actionCalls'), 1);
    assert.equal((await library.entry(ids[1])).in, 0, 'a failed range save changes no metadata');
    await evaluate('window.__actionCard.querySelector(".ds-toast-close").click();window.fetch=window.__actualFetch');
    await wait(`!${deleteButton(ids[1])}.disabled`);
    await evaluate(`${deleteButton(ids[1])}.click();document.querySelector("dialog.ask button.danger-solid").click()`);
    await wait('!!document.querySelector(".hand-recorder-library .empty-note")');
    assert.equal(await evaluate('document.querySelector(".recorder-play,.recorder-track,.recorder-time")'), null, 'deleting the last clip removes the whole transport');
    await navigate(server.base + '/settings/?module=bundled%3Ahand-recorder', '!!document.querySelector("input[name=maxClipDurationSeconds]")');
    assert.deepEqual(await evaluate('(()=>{const n=document.querySelector("input[name=maxClipDurationSeconds]");return [n.value,n.min,n.max,n.step]})()'), ['120', '5', '600', '1']);
  });
});
