import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import http from 'node:http';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';

import { ADB_MISSING, prep } from './parts.mjs';
import { movable } from './next.mjs';
import { countedPause } from './waits.mjs';
import { diagnosticText } from './diagnostics.mjs';
import { checkChoices, YES_NO, isYes } from './answers.mjs';

const execAdb = promisify(execFile);
export const headsetPackageIdentity = Object.freeze({ id:'dev.embeddedcheck.app', title:'Embedded Check', version:'1.0.0' });
const ID = headsetPackageIdentity.id;
const port = 20000 + Number(BigInt('0x' + createHash('sha256').update(ID).digest('hex')) % 20000n);
const within = (root, file) => { const rel = path.relative(root,file); return rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel); };

/** Reads the embedded server over the adb forward. fetch ignores a Host header; the server answers 403 to any Host but localhost:<port>. */
export function embeddedPage(port, timeoutMs = 10000) {
  return new Promise(resolve => {
    const request = http.get({ host: '127.0.0.1', port, path: '/', headers: { host: `localhost:${port}` }, timeout: timeoutMs }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve(response.statusCode >= 200 && response.statusCode < 300 ? Buffer.concat(chunks).length : 0));
      response.on('error', () => resolve(0));
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(0));
  });
}

/** Why the server did not answer: the device asleep, or the server stopped. */
export function offHeadVerdict(wakefulness, processRunning) {
  const asleep = /^(asleep|dozing)$/i.test(wakefulness ?? '');
  const app = processRunning === null ? 'the app process could not be read' : processRunning ? 'the app process was still running' : 'the app process was gone';
  return asleep
    ? `Device asleep: the Quest was ${wakefulness} after the ten minutes; ${app}.`
    : `Server stopped: the Quest was awake${wakefulness ? ` (${wakefulness})` : ''}; ${app}.`;
}

export async function headsetPackageAdb(workspace) {
  const config = path.join(workspace, 'config', 'plugins', 'platform-headset');
  let record;
  try { record = JSON.parse(await fs.readFile(path.join(config, 'installed.json'), 'utf8')); }
  catch (error) {
    const reason = error.code === 'ENOENT' ? 'is missing' : 'could not be read';
    // Build also needs the recorded, verified Meta helper. An adb on PATH cannot stand in for the setup record.
    throw new Error(`The workspace's Android tools record ${reason}.`, { cause: error });
  }
  const sdk = record?.androidSdk?.path;
  for (const folder of [record?.platformTools?.path, typeof sdk === 'string' ? path.join(sdk, 'platform-tools') : null]) {
    if (typeof folder !== 'string' || !path.isAbsolute(folder) || !within(config, folder)) continue;
    const exe = path.join(folder, process.platform === 'win32' ? 'adb.exe' : 'adb');
    if (await fs.stat(exe).then(stat => stat.isFile(), () => false)) return exe;
  }
  throw new Error(ADB_MISSING);
}

export async function packageJob(run, api, sleep, receipt, version, watchPackage) {
  const record = text => run.log.record(diagnosticText(String(text)));
  const lines = [], stop = watchPackage?.(decodeURIComponent(run.id), line => lines.push(diagnosticText(String(line))));
  const output = job => { for (const line of stop ? lines : job?.lines ?? []) record(`Package job line: ${line}`); };
  let job;
  try {
    let started;
    try { started = await api(run.port, 'POST', `/api/projects/${run.id}/package`, { receipt, version }, 600000); }
    catch (error) { record(`Package request failed: ${error.message}`); output(); throw error; }
    const until = Date.now() + 1800000;
    try {
      do { job = await api(run.port, 'GET', `/api/jobs/${started.id}`); if (['done', 'failed', 'cancelled'].includes(job.state)) break; await sleep(1000); } while (Date.now() < until);
    } catch (error) { record(`Package job request failed: ${error.message}`); output(job); throw error; }
    if (job?.state !== 'done' || !job.result?.zip) {
      record(`Package job: ${job?.state ?? 'no job'}${job?.error ? `: ${job.error}` : ''}`);
      output(job);
      throw new Error(`Headset package did not finish: ${job?.error ?? job?.state ?? 'no job'}.`);
    }
    return job;
  } finally { stop?.(); }
}

export async function headsetPackageCheck(run, step, api, sleep, { begin, wants, answer, reading, advance, signal, watchPackage }) {
  const root = run.workspace, adb = run.packageAdb, exec = run.exec ?? execAdb;
  const status=await api(run.port,'GET','/api/headset/device?connection=cable');
  if(!status.quest || status.quest.transport!=='usb' || status.problem)throw new Error(status.reason ?? 'Connect one Quest by USB and allow debugging.');
  const listing=(await exec(adb,['devices','-l'],{timeout:10000,windowsHide:true})).stdout;
  const usb=listing.split(/\r?\n/).map(line=>/^(\S+)\s+device\b/.exec(line.trim())).filter(match=>match && !match[1].includes(':'));
  if(usb.length!==1)throw new Error('Connect exactly one USB device for the Quest package check.');
  const serial=usb[0][1];
  const command = async (...args) => {
    try { return (await exec(adb,['-s',serial,...args],{timeout:60000,windowsHide:true,maxBuffer:2*1024*1024})).stdout.trim(); }
    catch (error) { throw Object.assign(new Error(`Android command failed: ${args.slice(0,2).join(' ')}.`),{code:error.code}); }
  };
  let installed = false, installedPath = null, forwarded = false, wifiChanged = false, wifiWasOn = false;
  const cleanup = async () => {
    const failures = [];
    if (wifiChanged) { try { await command('shell','svc','wifi',wifiWasOn?'enable':'disable'); wifiChanged=false; } catch { failures.push('restore Wi-Fi'); } }
    if (forwarded) { try { const list=await command('forward','--list'); if(list.split(/\r?\n/).some(line=>line.trim().split(/\s+/).slice(-2).join(' ')===`tcp:${port} tcp:${port}`))await command('forward','--remove',`tcp:${port}`); forwarded=false; } catch { failures.push('remove the adb forward'); } }
    if (installed) { try { const current=await command('shell','pm','path',ID); if(!installedPath || current!==installedPath)throw new Error('Package changed'); await command('uninstall',ID); installed=false; } catch { failures.push('remove the test app'); } }
    if (failures.length) throw new Error(`Could not ${failures.join(', ')}.`);
  };
  run.cleanup = cleanup;
  try {
    step('Preparing the package. Leave the headset off.');
    await command('get-state');
    let present=false;
    try { present=/^package:/m.test(await command('shell','pm','path',ID)); }
    catch (error) { if(error.code!==1)throw error; }
    if(present)throw new Error('The test package is already installed. Preserve it; this check does not replace existing apps.');
    const check = await api(run.port,'GET',`/api/projects/${run.id}`);
    const headset={...(check.manifest.plugins?.headset ?? {}),...headsetPackageIdentity};
    delete headset.embed;
    const manifest={...check.manifest,target:'webxr',platform:'headset',plugins:{...check.manifest.plugins,headset}};
    await api(run.port,'PUT',`/api/projects/${run.id}/manifest`,{manifest,mtimeMs:check.manifestMtimeMs});
    let view=await api(run.port,'GET',`/api/projects/${run.id}/portable-run`);
    if(view.platform!=='headset')view=await run.runOnDesktop(view,'headset');
    const receipt=(await api(run.port,'GET',`/api/projects/${run.id}/portable-run/build`)).receipt;
    const major=Math.floor(Date.now()/1000)%200000+1,version=`${major}.0.0`;
    step('building the embedded test package. This part cannot be cut short.', prep.build);
    const job=await packageJob(run,api,sleep,receipt,version,watchPackage);
    const apk=await fs.realpath(job.result.zip),builds=await fs.realpath(path.join(root,'builds'));
    if(!within(builds,apk)||!apk.toLowerCase().endsWith('.apk'))throw new Error('The package result is outside the workspace builds folder.');
    step('transferring and installing the owned package on the headset', prep.install);
    await command('install',apk);installed=true;
    step('verifying the installed package on this headset', prep.verify);
    installedPath=await command('shell','pm','path',ID);
    if(!/^package:\/[^\r\n]+$/.test(installedPath))throw new Error('Could not identify the installed test package.');
    reading?.({label:'Package verified'});
    const activities=(dump,onlyResumed)=>{
      const task=new RegExp(`Task\\{[^\\n]*#(\\d+)[^\\n]*\\bA=[^\\s]*:${ID.replaceAll('.', '\\.')}(?:\\s|\\})`);
      const ids=new Set([...dump.matchAll(new RegExp(task.source,'g'))].map(match=>match[1]));
      return dump.split(/\r?\n/).filter(line=>(!onlyResumed || /topResumedActivity|mResumedActivity/.test(line)) && /com\.oculus\.browser\/(?:com\.oculus\.browser)?\.WebXRCustomTabActivity\b/.test(line)).map(line=>{
        const record=/ActivityRecord\{([^\s]+)/.exec(line)?.[1], taskId=/\bt(\d+)\b/.exec(line)?.[1];
        return record && ids.has(taskId) ? record : null;
      }).filter(Boolean);
    };
    const wakefulness=async()=>{ try { return /mWakefulness=(\w+)/.exec(await command('shell','dumpsys','power'))?.[1] ?? null; } catch { return null; } };
    const evidence=async reason=>{
      const record=line=>run.log.record(diagnosticText(String(line)));
      try {
        record(`Open diagnostics (${reason}); wakefulness ${await wakefulness() ?? 'unreadable'}.`);
        const dump=await command('shell','dumpsys','activity','activities');
        const pattern=new RegExp(`${ID.replaceAll('.','\\.')}|com\\.oculus\\.browser`);
        for(const line of dump.split(/\r?\n/).filter(line=>pattern.test(line)&&/Task\{|ActivityRecord|topResumedActivity|mResumedActivity|mFocusedApp|realActivity/.test(line)).slice(0,60))record(`Activity line: ${line.trim()}`);
        const log=await command('logcat','-d','-v','threadtime','-t','3000');
        const wanted=new RegExp(`TWA|TrustedWeb|Digital ?Asset|verif|AndroidRuntime|FATAL|EmbeddedLauncher|EmbeddedServer|${ID.replaceAll('.','\\.')}`,'i');
        for(const line of log.split(/\r?\n/).filter(line=>wanted.test(line)).slice(-80))record(`Logcat line: ${line.trim()}`);
      } catch (error) { record(`Open diagnostics could not be read: ${error.message}`); }
    };
    const awake=async()=>{
      const until=Date.now()+15000;
      let state=await wakefulness();
      if(state && state!=='Awake'){ await command('shell','input','keyevent','KEYCODE_WAKEUP').catch(()=>{}); do { await sleep(1000); state=await wakefulness(); } while(state && state!=='Awake' && Date.now()<until); }
      if(state && state!=='Awake')throw new Error(`The Quest stayed ${state} after the headset was put on.`);
    };
    const open=async()=>{
      try { await launch(); } catch (error) { await evidence(error.message); throw error; }
    };
    const launch=async()=>{
      const before=new Set(activities(await command('shell','dumpsys','activity','activities'),false));
      const output=await command('shell','monkey','-p',ID,'-c','android.intent.category.LAUNCHER','1');
      if(!/Events injected:\s*1/.test(output))throw new Error('The Quest launcher did not open the test app.');
      const deadline=Date.now()+30000;
      do { if(activities(await command('shell','dumpsys','activity','activities'),true).some(record=>!before.has(record)))return;await sleep(1000); } while(Date.now()<deadline);
      throw new Error('A new resumed WebXRCustomTabActivity was not found in the test app task.');
    };
    const observe=async label=>{
      if (!answer || !isYes(await answer(`${label}: can you see the room and your hands in the app?`, checkChoices(`${label}: can you see the room and your hands in the app?`, YES_NO)))) throw new Error(`${label}: wearer did not confirm MR with hands.`);
      return `${label}: wearer confirmed MR with hands.`;
    };
    const wear=async()=>{
      run.wear?.begin();step('Put on the headset for the package checks.');
      if(!answer)throw new Error('Wearer observation required: Headset on.');
      if(!isYes(await answer('Is the headset on?',YES_NO)))throw new Error('The headset was not put on.');
      await awake();
    };
    const results=[];
    if(begin('library')) { await wear();await open();reading?.({label:'Activity resumed'});results.push(await observe('First launch')); }
    if(begin('offline')) {
    if(!wants('library'))await wear();
    step('reopening the embedded app with Wi-Fi off');
    const wifi=await command('shell','cmd','wifi','status');
    if(/wi-?fi is enabled/i.test(wifi))wifiWasOn=true;
    else if(!/wi-?fi is disabled/i.test(wifi))throw new Error('Could not determine the original Quest Wi-Fi state.');
    if(wifiWasOn){
      wifiChanged=true;await command('shell','svc','wifi','disable');
      const deadline=Date.now()+15000;let current='';
      do { current=await command('shell','cmd','wifi','status');if(/wi-?fi is disabled/i.test(current))break;await sleep(1000); } while(Date.now()<deadline);
      if(!/wi-?fi is disabled/i.test(current))throw new Error('The Quest did not report Wi-Fi disabled.');
    }
    await command('shell','am','force-stop',ID);
    await open();reading?.({label:'Offline activity resumed'});results.push(await observe('Offline launch'));
    }
    run.wear?.end();
    if(begin('ten-min')) {
    if(wifiChanged) { await command('shell','svc','wifi',wifiWasOn?'enable':'disable');wifiChanged=false; }
    step('Leave the headset off. Checking the embedded server after 10 minutes.');
    if(!wants('library')&&!wants('offline')){await wear();await open();run.wear?.end();step('Leave the headset off. Checking the embedded server after 10 minutes.');}
    const sleepBefore=await wakefulness();
    await command('forward','--no-rebind',`tcp:${port}`,`tcp:${port}`);forwarded=true;
    const next=movable(advance,signal),since=Date.now();
    let moved;try { moved=await countedPause(600,'Checking the embedded server.',ms=>next.pause(ms)); } finally { next.end(); }
    const length=await embeddedPage(port),sleepAfter=await wakefulness();
    run.log.record(`Ten minutes off-head: the Quest was ${sleepBefore ?? 'unreadable'} before and ${sleepAfter ?? 'unreadable'} after.`);
    if(!length) {
      const running=await command('shell','pidof',ID).then(out=>out.length>0,error=>error.code===1?false:null);
      const gap=`The embedded server did not answer with the headset off; off-head persistence was not confirmed. ${offHeadVerdict(sleepAfter,running)}`;
      return {phases:[],results:[...results,gap],missing:[{part:'ten-min',text:gap}]};
    }
    reading?.({label:'Serving after ten minutes',...(moved ? { movedOn: true } : {})});
    results.push(moved ? `Moved on after ${Math.round((Date.now()-since)/1000)} s; the embedded server answered then.` : 'The embedded server answered after 10 minutes off-head. No XR frames or continuous availability were measured.');
    }
    return {phases:[],results};
  } finally {
    if(wifiChanged||forwarded||installed)step('restoring the Quest\'s Wi-Fi, removing the adb forward and the test app. This cannot be cut short, so Next waits until it is done.');
    await cleanup();run.cleanup=null;
  }
}
