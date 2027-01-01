import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as pause } from 'node:timers/promises';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { inspectZip } from '../src/artifact-zip.ts';
import { TestArchive } from '../src/debug-test-archive.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';

const hosted = process.platform === 'win32' && process.env.RUNNER_ENVIRONMENT === 'github-hosted' && process.env.GITHUB_WORKFLOW === 'CI lanes';

// The task asks for real Explorer and browser attachment pastes; the dedicated hosted lane owns its entire clipboard.
const desktopScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
if (-not [Environment]::UserInteractive) { throw 'The hosted runner has no interactive desktop.' }
$saved = [System.Windows.Forms.Clipboard]::GetDataObject()
try {
  [Console]::WriteLine('ready')
  while ($null -ne ($line = [Console]::ReadLine())) {
    $request = ConvertFrom-Json $line
    $files = [System.Windows.Forms.Clipboard]::GetFileDropList()
    if ($files.Count -ne 1 -or [IO.Path]::GetFileName($files[0]) -cne $request.name) { throw 'The Windows clipboard does not have exactly the selected file.' }
    $shell = New-Object -ComObject Shell.Application
    $shell.Explore([string]$request.destination)
    $end = [DateTime]::UtcNow.AddSeconds(12)
    $window = $null
    while (-not $window -and [DateTime]::UtcNow -lt $end) {
      $window = $shell.Windows() | Where-Object { $_.Document.Folder.Self.Path -eq $request.destination } | Select-Object -First 1
      if (-not $window) { Start-Sleep -Milliseconds 50 }
    }
    if (-not $window) { throw 'Explorer did not open a window on the hosted runner desktop.' }
    try {
      $window.Document.Folder.Self.InvokeVerb('paste')
      $target = [IO.Path]::Combine($request.destination, $request.name)
      while (-not [IO.File]::Exists($target) -and [DateTime]::UtcNow -lt $end) { Start-Sleep -Milliseconds 50 }
      if (-not [IO.File]::Exists($target)) { throw 'Explorer did not paste the file into the destination folder.' }
    } finally { $window.Quit() }
    [Console]::WriteLine('pasted')
  }
} finally {
  if ($null -eq $saved) { [System.Windows.Forms.Clipboard]::Clear() }
  else { [System.Windows.Forms.Clipboard]::SetDataObject($saved, $true, 8, 40) }
  [Console]::WriteLine('restored')
}
`;

test('Debug Tests copies actual report, check log and ZIP files for Explorer and Chrome attachment paste on hosted Windows', { skip: !hosted, timeout: 150_000 }, async t => {
  assert.ok(process.env.XRB_TEST_BROWSER, 'the hosted files lane provides Chrome');
  const workspace = await temporaryDirectory(t, { prefix:'debug-file-paste' }), diagnosticsDir = path.join(workspace, 'diagnostics');
  const archive = new TestArchive(diagnosticsDir), id = randomUUID(), start = Date.now();
  const log = 'pc-check-pointer-input-2026-12-31-183627-Live Pointer.txt';
  const retry = 'pc-check-pointer-input-2026-12-31-183627-attempt-2.txt';
  const retryText = 'Point at a button, then pinch. The button pressed.';
  const selection = { id, check:'pointer-input', part:'all', platform:'headset', app:'bundled:ui-kit', build:'unavailable', start, status:'Running', outcome:'running', instruction:'Preparing the selected check.', current:null, completed:[], prompt:null, attempt:1, files:[], shareableLog:true } as const;
  const run = { ...selection, completed:[], files:[] };
  const lease = await archive.lock();
  try {
    await archive.begin(run);
    await fs.writeFile(path.join(archive.folder(run),log),'Live Pointer: the controller models and their rays were visible.\n');
    await fs.writeFile(path.join(archive.folder(run),retry),retryText);
    await archive.finish({ ...run, status:'Done', outcome:'recorded', current:'input', completed:['models','pointer','input'] }, [
      { part:'pointer', attempt:1, question:'Hold both controllers and point at a button on the panel. Do you see the controller models and their rays?', answer:'Models and rays' },
    ], []);
  } finally { await lease.release(); }
  const panel = createServer({ repo:REPO, workspace, diagnosticsDir, port:await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port,'127.0.0.1',resolve)); t.after(() => panel.close());
  const ps = spawn('powershell.exe',['-NoProfile','-NonInteractive','-STA','-Command',desktopScript],{ stdio:['pipe','pipe','inherit'], windowsHide:true });
  const lines = createInterface({ input:ps.stdout })[Symbol.asyncIterator]();
  const stopped = new Promise<number|null>((resolve, reject) => ps.once('error',reject).once('close',resolve));
  try {
    assert.equal((await lines.next()).value,'ready', 'the hosted Windows desktop owns a clipboard');
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await navigate(`${panel.url}debug/#test`, `!!document.querySelector('[aria-label="Case catalog"] .ds-sidebar-list-item')`);
      await evaluate(`[...document.querySelectorAll('.ds-sidebar-list-item')].find(e=>e.textContent.includes('Live Pointer and Input')).click()`);
      await evaluate(`[...document.querySelectorAll('[aria-label="Test results"] [role=tab]')].find(e=>e.textContent.startsWith('Results')).click()`);
      const wait = async (expression: string) => {
        for (const end = Date.now()+10000; Date.now()<end;) { const value = await evaluate(expression); if (value) return value; await pause(40); }
        assert.fail(expression);
      };
      await wait(`!!document.querySelector('[data-run="${id}"] summary')`);
      const artifact = (await archive.history())[0].files.find(file => file.id === 'archive')!, name = artifact.name;
      // The result's one Copy puts the run's ZIP on the clipboard with the row closed, then with its report open, where the
      // ZIP row has no Copy of its own.
      const selector = `[data-run="${id}"] [aria-label^="Copy ZIP of result "]`;
      for (const index of [0, 1]) {
        if (index === 1) {
          await evaluate(`document.querySelector('[data-run="${id}"] summary').click()`);
          await wait(`document.querySelectorAll('[aria-label="Saved files"] li').length===1`);
          assert.deepEqual(await evaluate(`[...document.querySelectorAll('[aria-label="Saved files"] li span.ds-setup-label')].map(e=>e.textContent)`),[name],'the ZIP is the report\'s only file row');
          assert.deepEqual(await evaluate(`[...document.querySelectorAll('[aria-label="Saved files"] li button')].map(e=>e.getAttribute('aria-label'))`),[`Show ${name} in Explorer`]);
        }
        await evaluate(`(() => { const button=document.querySelector(${JSON.stringify(selector)}); button.click(); button.click(); })()`);
        await wait(`!!document.querySelector(${JSON.stringify(selector)}).parentElement.querySelector('.ds-copy-pill.is-shown')`);
        const destination = path.join(workspace, `Explorer paste ${index}`);
        await fs.mkdir(destination);
        ps.stdin.write(JSON.stringify({name,destination})+'\n');
        assert.equal((await lines.next()).value,'pasted', `${name} pasted into an Explorer window`);
        const pastedFile = path.join(destination,name);
        const bytes = await fs.readFile(pastedFile);
        const members = new Map<string,string>();
        await inspectZip(pastedFile, async (member, stream) => {
          const chunks: Buffer[] = [];
          for await (const chunk of stream) chunks.push(Buffer.from(chunk));
          members.set(member,Buffer.concat(chunks).toString());
        });
        assert.deepEqual([...members.keys()].sort(),['report.json',log,retry].sort(),'the ZIP holds the report and every log the run saved');
        assert.equal(members.get(retry),retryText);
        const original = await archive.file(id,artifact.id,false);
        assert.deepEqual(bytes,await fs.readFile(original.full),`${name} has exactly the saved sharing bytes`);
        await send('Page.bringToFront');
        await evaluate(`(() => { const target=document.createElement('textarea'); target.setAttribute('aria-label','Paste attachment');
          target.addEventListener('paste',async e=>{e.preventDefault(); const f=[...e.clipboardData.files];
          window.pastedAttachment=await Promise.all(f.map(async file=>[file.name,[...new Uint8Array(await file.arrayBuffer())]]));});
          target.style.position='fixed';target.style.inset='0 auto auto 0';document.body.append(target);target.focus();window.pastedAttachment=null; })()`);
        const press = { key:'v', code:'KeyV', windowsVirtualKeyCode:86, modifiers:2 };
        await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...press,commands:['Paste']});
        await send('Input.dispatchKeyEvent',{type:'keyUp',...press});
        assert.deepEqual(await wait('window.pastedAttachment'),[[name,[...bytes]]],`${name} attaches from the real Chrome paste event`);
        await evaluate(`document.querySelector('[aria-label="Paste attachment"]').remove()`);
      }
    }, { headed:true });
  } finally {
    ps.stdin.end();
    assert.equal(await stopped,0,'the hosted clipboard process exits after restoring the old clipboard');
  }
});
