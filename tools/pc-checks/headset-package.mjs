import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import http from 'node:http';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';

import { ADB_MISSING, PREPARATION } from './parts.mjs';
import { movable } from './next.mjs';
import { countDown } from './waits.mjs';
import { diagnosticText } from './diagnostics.mjs';
import { YES_NO, isYes } from './answers.mjs';

const execAdb = promisify(execFile);
/** How long Still serving after 3 minutes leaves the headset off before it reads the embedded page over USB. */
export const SERVING_S = 180;
/** How often Still serving after 3 minutes reads the page during its wait, so a miss shows when the server stopped. */
export const SERVING_READ_S = 30;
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
    ? `Device asleep: the Quest was ${wakefulness} after the 3 minutes; ${app}.`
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

export async function headsetPackageCheck(run, step, api, sleep, { begin, wants, answer, reading, advance, signal }) {
  const adb = run.packageAdb, exec = run.exec ?? execAdb, prepared = run.testPackage;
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
  let forwarded = false, wifiChanged = false, wifiWasOn = false;
  // The test app stays installed: Prerequisites built, installed and verified it before Play, and the next run reuses it.
  const cleanup = async () => {
    const failures = [];
    if (wifiChanged) { try { await command('shell','svc','wifi',wifiWasOn?'enable':'disable'); wifiChanged=false; } catch { failures.push('restore Wi-Fi'); } }
    if (forwarded) { try { const list=await command('forward','--list'); if(list.split(/\r?\n/).some(line=>line.trim().split(/\s+/).slice(-2).join(' ')===`tcp:${port} tcp:${port}`))await command('forward','--remove',`tcp:${port}`); forwarded=false; } catch { failures.push('remove the adb forward'); } }
    if (failures.length) throw new Error(`Could not ${failures.join(', ')}.`);
  };
  run.cleanup = cleanup;
  try {
    // Play read the rows again; this confirms once more that this Quest holds the test app Prerequisites installed.
    let installed = null;
    try { installed = prepared ? /versionName=(\S+)/.exec(await command('shell','dumpsys','package',ID))?.[1] ?? null : null; } catch { installed = null; }
    if (!prepared || installed !== prepared.version) throw new Error(`${PREPARATION['test-install']} is no longer ready. See Prerequisites.`);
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
    // What a miss after the wait leaves for the report: the forward, the app's service, what listens on its port and the
    // Quest's log since the wait began, kept to the app, the browser and the embedded server.
    const missEvidence=async questSince=>{
      const record=line=>run.log.record(diagnosticText(String(line)));
      const read=async(label,args,keep)=>{
        try { for(const line of (await command(...args)).split(/\r?\n/).filter(keep).slice(-200))record(`${label}: ${line.trim()}`); }
        catch (error) { record(`${label} could not be read: ${error.message}`); }
      };
      const pattern=new RegExp(`${ID.replaceAll('.','\\.')}|com\\.oculus\\.browser|EmbeddedServer|EmbeddedLauncher|EmbeddedService|AndroidRuntime|FATAL`,'i');
      await read('adb forward',['forward','--list'],line=>line.trim().length>0);
      await read('Service line',['shell','dumpsys','activity','services',ID],line=>line.trim().length>0);
      await read('Listening',['shell','netstat','-ltn'],line=>line.includes(`:${port}`));
      await read('Logcat since the wait',['logcat','-d','-v','threadtime','-b','events,main,system,crash',...(questSince?['-T',`'${questSince}'`]:['-t','3000'])],line=>pattern.test(line));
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
      if (!answer) throw new Error(`${label}: wearer observation required.`);
      const room = isYes(await answer('Can you see the room?', YES_NO));
      const hands = isYes(await answer('Can you see your hands?', YES_NO));
      if (!room || !hands) throw new Error(`${label}: ${room ? 'hands not seen' : hands ? 'room not seen' : 'room and hands not seen'}.`);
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
    run.log.record(`Wi-Fi before the reopen: ${wifiWasOn ? 'On, turned Off for it' : 'Off already'}.`);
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
    if(begin('three-min')) {
    if(wifiChanged) { await command('shell','svc','wifi',wifiWasOn?'enable':'disable');wifiChanged=false;run.log.record('Wi-Fi restored to On after the reopen.'); }
    step('Leave the headset off. Checking the embedded server after 3 minutes.');
    if(!wants('library')&&!wants('offline')){await wear();await open();run.wear?.end();step('Leave the headset off. Checking the embedded server after 3 minutes.');}
    const sleepBefore=await wakefulness();
    await command('forward','--no-rebind',`tcp:${port}`,`tcp:${port}`);forwarded=true;
    // The Quest's own clock, so the logcat read after a miss starts where the wait began.
    const questSince=await command('shell','date',"'+%m-%d %H:%M:%S.000'").catch(()=>null);
    const next=movable(advance,signal),since=Date.now(),until=since+SERVING_S*1000,count=countDown(SERVING_S,'Checking the embedded server.');
    // Read every SERVING_READ_S during the wait, so a server that stops before the end shows when it stopped.
    let moved=false,firstMiss=null;
    try {
      while(Date.now()<until) {
        if(await next.pause(Math.min(SERVING_READ_S*1000,until-Date.now()))) { moved=true; break; }
        if(Date.now()<until-1000 && firstMiss===null && !await embeddedPage(port,3000)) { firstMiss=Math.round((Date.now()-since)/1000); run.log.record(`First miss during the wait: no answer ${firstMiss} s after the headset came off.`); }
      }
    } finally { count.end(); next.end(); }
    const length=await embeddedPage(port),sleepAfter=await wakefulness();
    run.log.record(`3 minutes off-head: the Quest was ${sleepBefore ?? 'unreadable'} before and ${sleepAfter ?? 'unreadable'} after.`);
    if(!length) {
      const running=await command('shell','pidof',ID).then(out=>out.length>0,error=>error.code===1?false:null);
      // The server serves while the app's browser task is open (EmbeddedService stops with the task), so whether the task is
      // still there says whether a stopped server is a fault or the Quest closing the app.
      const open=await command('shell','dumpsys','activity','activities').then(dump=>activities(dump,false).length>0,()=>null);
      await evidence('no answer after 3 minutes');
      await missEvidence(questSince);
      const task=open===null?'Whether its browser task was still open could not be read.':open?'Its browser task was still open.':'Its browser task was gone, and the server stops with it.';
      const gap=`The embedded server did not answer with the headset off${firstMiss===null?'':` (first miss after ${firstMiss} s)`}; off-head persistence was not confirmed. ${offHeadVerdict(sleepAfter,running)} ${task}`;
      return {phases:[],results:[...results,gap],missing:[{part:'three-min',text:gap}]};
    }
    reading?.({label:'Serving after 3 minutes',...(moved ? { movedOn: true } : {})});
    results.push(moved ? `Moved on after ${Math.round((Date.now()-since)/1000)} s; the embedded server answered then.` : 'The embedded server answered after 3 minutes off-head. No XR frames or continuous availability were measured.');
    }
    return {phases:[],results};
  } finally {
    if(wifiChanged||forwarded)step('restoring the Quest\'s Wi-Fi and removing the adb forward. This cannot be cut short, so Next waits until it is done.');
    await cleanup();run.cleanup=null;
  }
}
