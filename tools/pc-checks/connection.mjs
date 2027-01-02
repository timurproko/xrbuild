// The Quest connection check (Debug Tests only; docs/pc-checks.md): Cable, Cable after Wi-Fi and Wi-Fi steps, each alone or
// all in that order, into one log. The panel sleeps, wakes and reads the Quest over adb itself; the person acts four times in
// All steps (the Cable look, the unplug, the Wi-Fi look and the replug). Every 3 s, as the Run card does, it reads the panel's headset status, adb's device list and
// the Quest's power words, so each answer rests on timed readings across a step rather than one look. It never restarts
// the ADB server, never reconnects a transport itself and never changes a Windows device: the panel's own Play and
// Disconnected press are the only actions that touch the connection.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { adbInterface, adbServerPid, adbVersion, badgeOf, classifyMiss, connectionVerdicts, describeInventory, describePnp, drops, powerState, powerWords, readInventory, readPnp, sourceLines, transportSteps, PLUGGED_LEGS, AWAKE_LEGS } from './connection-evidence.mjs';
import { YES_NO, isYes } from './answers.mjs';
import { RECONNECT_USB, UNPLUG_USB } from './dialog-copy.mjs';
import { movable } from './next.mjs';
import { countDown } from './waits.mjs';
import { ADB_MISSING } from './parts.mjs';
import { wakeAttempt } from './wake-evidence.mjs';

const exec = promisify(execFile);
// How long the check waits and reads; a test passes shorter ones. The Run card reads the headset every `pollMs` and gives
// up on one read after `readMs` (headset-link.ts). Idle spans many reads; a leg gives the badge a few reads to follow a
// change; `settleS` is how long Cable may take to come back; `restartS` covers a headset restart. A Wi-Fi Play that has
// waited `wifiAloneS` for its Quest asks the wearer for the power button. `lagS` after the wearer says the headset changed
// is left out of the verdicts: one poll plus the panel's 1 s shared answer can still show the state from before.
// `sleepS` is how long the Quest has to sleep by itself before the panel sends sleep, `wakeS` how long each wake attempt gets,
// `buttonS` how long the power button fallback waits, `unwornS` the unworn Wi-Fi wait, `unplugS` and `replugS` how long a cable
// action has to show in adb.
export const TIMES = { pollMs: 3000, readMs: 15000, idleS: 10, offS: 10, legS: 20, settleS: 30, restartS: 180, playAnswerS: 120, wifiAloneS: 60, lagS: 5, sleepS: 60, wakeS: 15, buttonS: 60, unwornS: 30, unplugS: 120, replugS: 120 };
// Read-only: the Quest's USB functions, present or remembered. Changing a device would need an administrator.
const PNP = "$ErrorActionPreference='SilentlyContinue'; ConvertTo-Json -Compress -InputObject @(Get-PnpDevice -InstanceId 'USB\\VID_2833*' | ForEach-Object { [pscustomobject]@{ n=$_.FriendlyName; c=$_.Class; s=$_.Status; p=$_.Present; e=[int]$_.ConfigManagerErrorCode; i=$_.InstanceId } })";

/**
 * The adb the panel runs (headset-adb.ts pinnedAdb), found the same way: an adb of another version would restart the
 * shared server, which drops every transport this check reads.
 */
export async function panelAdb(workspace) {
  let record;
  try { record = JSON.parse(await fs.readFile(path.join(workspace, 'config', 'plugins', 'platform-headset', 'installed.json'), 'utf8')); } catch { return null; }
  const sdk = record?.androidSdk?.path;
  for (const folder of [record?.platformTools?.path, typeof sdk === 'string' ? path.join(sdk, 'platform-tools') : null]) {
    if (typeof folder !== 'string' || !path.isAbsolute(folder)) continue;
    const exe = path.join(folder, process.platform === 'win32' ? 'adb.exe' : 'adb');
    if (await fs.stat(exe).then(stat => stat.isFile(), () => false)) return exe;
  }
  return null;
}

/**
 * A reader of the one ready Quest's power state ('asleep', 'awake' or 'unknown') over the panel's adb, or null when adb or the
 * Quest cannot be read, so a caller waits on power or falls back to asking.
 */
export async function powerReader(workspace, readers = null) {
  if (!readers) { const adb = await panelAdb(workspace); if (!adb) return null; readers = machineReaders(adb); }
  return async () => {
    const text = await readers.devices();
    const rows = text === null ? [] : readInventory(text, new Map()).rows.filter(row => row.state === 'device');
    if (rows.length !== 1) return null;
    const words = await readers.power(rows[0].serial);
    return words === null ? null : powerState(powerWords(words));
  };
}

/** What the check reads from this PC beside the panel. Each read answers null when it cannot be made. */
export function machineReaders(adb) {
  const run = (file, args, timeout, withErrors = false) => exec(file, args, { timeout, windowsHide: true, encoding: 'utf8', maxBuffer: 4 << 20 })
    .then(({ stdout, stderr }) => withErrors ? `${stdout}\n${stderr}` : stdout, () => null);
  const windows = process.platform === 'win32';
  return {
    // adb writes its server start notices to stderr; they are how a restarted server shows in the log.
    devices: () => run(adb, ['devices', '-l'], 5000, true),
    power: serial => run(adb, ['-s', serial, 'shell', 'dumpsys', 'power'], 2000),
    version: () => run(adb, ['version'], 5000),
    server: async () => windows ? adbServerPid(await run('netstat', ['-ano', '-p', 'TCP'], 5000)) : null,
    // Each answers its output, or null when adb refused: the keyevents Android documents and Meta's power-service broadcasts.
    sleep: serial => run(adb, ['-s', serial, 'shell', 'input', 'keyevent', 'KEYCODE_SLEEP'], 3000, true),
    wake: serial => run(adb, ['-s', serial, 'shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], 3000, true),
    putOn: serial => run(adb, ['-s', serial, 'shell', 'am', 'broadcast', '-a', 'com.oculus.vrpowermanager.prox_close'], 3000, true),
    handBack: serial => run(adb, ['-s', serial, 'shell', 'am', 'broadcast', '-a', 'com.oculus.vrpowermanager.automation_disable'], 3000, true),
    pnp: async () => windows ? readPnp(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PNP], 30000)) : readPnp(null),
  };
}

/** Timed reads: a background read every 3 s tagged with the current leg, and reads the steps make themselves. */
class Readings {
  constructor(run, { api, readers, signal, times, instruction = () => {}, countdown = () => {} }) {
    Object.assign(this, { run, api, readers, signal, times, instruction, countdown });
    this.labels = new Map(); this.samples = []; this.leg = 'start'; this.connection = 'cable'; this.server = undefined; this.t0 = Date.now(); this.last = null;
  }
  at() { return Math.round((Date.now() - this.t0) / 100) / 10; }
  record(text) { this.run.log.record(`+${this.at()} s ${text}`); }
  async inventory() {
    const text = await this.readers.devices();
    return text === null ? null : readInventory(text, this.labels);
  }
  async read({ connection = this.connection, fresh = false, press = false, leg = this.leg } = {}) {
    const route = press ? '/api/headset/device/refresh' : `/api/headset/device?connection=${connection}${fresh ? '&fresh=1' : ''}`;
    const answer = await this.api(this.run.port, press ? 'POST' : 'GET', route, press ? {} : undefined, this.times.readMs).then(status => ({ status }), error => ({ error: error.message }));
    const inventory = await this.inventory();
    const usb = inventory?.rows.filter(row => row.transport === (connection === 'wifi' ? 'wifi' : 'usb') && row.state === 'device') ?? [];
    const power = usb.length === 1 ? await this.readers.power(usb[0].serial).then(text => text === null ? 'unreadable' : powerWords(text)) : null;
    const server = await this.readers.server();
    if (this.server !== undefined && server !== this.server) this.record(`ADB server ${this.server === null ? 'started' : server === null ? 'stopped' : 'restarted'}: process ${this.server ?? 'none'} to ${server ?? 'none'}.`);
    this.server = server;
    const { status, error } = answer;
    const sample = { t: this.at(), leg, connection, badge: status ? badgeOf(status) : 'Read failed', quest: status?.quest?.transport ?? null, waiting: status?.waiting === true, power, rows: inventory?.rows.map(({ serial, ...row }) => row) ?? null };
    this.samples.push(sample);
    const said = status?.quest ? `${status.quest.name}, ${status.quest.transport}` : status?.reason ?? error;
    this.record(`[${leg}] ${connection === 'cable' ? 'Cable' : 'WiFi'}${fresh ? ' fresh read' : press ? ' Disconnected press' : ''}: ${sample.badge}${said ? ` (${said})` : ''}${status?.problem ? ' [problem]' : ''} | adb: ${inventory ? describeInventory(inventory) : 'unreadable'}${power ? ` | power: ${power}` : ''}`);
    this.last = { sample, inventory, status: status ?? null };
    return this.last;
  }
  set(leg, connection = this.connection) {
    this.leg = leg; this.connection = connection;
    this.record(`Leg: ${leg}, ${connection === 'cable' ? 'Cable' : 'WiFi'} selected.`);
  }
  /** Sends `action` (sleep, wake, putOn or handBack) to the Quest on `connection`; whether adb took it. */
  async quest(action, connection = this.connection) {
    const inventory = await this.inventory();
    const rows = inventory?.rows.filter(row => row.transport === (connection === 'wifi' ? 'wifi' : 'usb') && row.state === 'device') ?? [];
    if (rows.length !== 1) { this.record(`${action} over adb (${connection}): not sent, ${rows.length} ready ${connection === 'wifi' ? 'Wi-Fi' : 'USB'} transports.`); return false; }
    const answer = await this.readers[action](rows[0].serial);
    this.record(`${action} over adb (${connection}): ${answer === null ? 'adb refused it' : 'sent'}.`);
    return answer !== null;
  }
  /** The Quest's power words now, over `connection`, or null when adb cannot be read. */
  async powerOf(connection = this.connection) {
    const inventory = await this.inventory();
    const rows = inventory?.rows.filter(row => row.transport === (connection === 'wifi' ? 'wifi' : 'usb') && row.state === 'device') ?? [];
    if (rows.length !== 1) return null;
    const text = await this.readers.power(rows[0].serial);
    return text === null ? null : powerWords(text);
  }
  /**
   * Waits up to `sleepS` for the Quest's own sleep by reading its power, then sends the sleep keyevent and waits for that.
   * Resolves to who slept it: 'its own', 'adb keyevent', or null when it never read asleep.
   */
  async toSleep(leg, connection, shown) {
    this.set(leg, connection);
    const asleep = sample => powerState(sample.power) === 'asleep';
    if (await this.until(asleep, this.times.sleepS, shown, 'Sending sleep over adb.')) return 'its own';
    if (this.next?.moved()) return null;
    this.record(`Not asleep after ${this.times.sleepS} s: sending the sleep keyevent.`);
    await this.quest('sleep', connection);
    return await this.until(asleep, this.times.legS, shown, 'Still awake.') ? 'adb keyevent' : null;
  }
  /**
   * Wakes the Quest: the wake keyevent, then Meta's put-on broadcast with the sensor handed back, then the power button
   * (asked for on screen, read by the panel). Resolves to what woke it, or null.
   */
  async toWake(leg, connection, shown) {
    this.set(leg, connection);
    const awake = sample => powerState(sample.power) === 'awake';
    await this.quest('wake', connection);
    if (await this.until(awake, this.times.wakeS, shown, 'Still asleep. Sending the put-on broadcast.')) return 'the wake keyevent';
    if (this.next?.moved()) return null;
    await this.quest('putOn', connection);
    await this.quest('handBack', connection);
    if (await this.until(awake, this.times.wakeS, shown, 'Still asleep.')) return 'the put-on broadcast';
    if (this.next?.moved()) return null;
    this.record('adb did not wake the Quest: the power button is the fallback.');
    this.instruction('Press the Quest\'s power button once, on its left side. Leave it off your head.', 'Press the Quest\'s power button once', undefined);
    return await this.until(awake, this.times.buttonS, 'Press the Quest\'s power button once', 'Still asleep. Ending this step.') ? 'the power button' : null;
  }
  /** Runs `work` with the headset worn and adds its time to the worn total the results state. */
  async worn(run, work) {
    const begun = Date.now();
    run.wear?.begin();
    try { return await work(); } finally { run.wear?.end(); this.wornMs = (this.wornMs ?? 0) + Date.now() - begun; }
  }
  /** Reads Cable each second, whatever the selected link, until `test` passes a read or `seconds` end. Resolves to that read. */
  async untilCable(test, seconds, shown, then) {
    const count = this.counting(seconds, then, shown, true), end = Date.now() + seconds * 1000;
    try {
      for (;;) {
        const { sample } = await this.read({ connection: 'cable' });
        if (test(sample)) return sample;
        if (Date.now() > end || this.next?.moved()) return null;
        await this.pause(1000);
      }
    } finally { count.end(); }
  }
  start() {
    const halt = new AbortController(), signal = this.signal ? AbortSignal.any([halt.signal, this.signal]) : halt.signal;
    this.halt = halt;
    this.loop = (async () => {
      try { while (!signal.aborted) { await this.read(); await delay(this.times.pollMs, undefined, { signal }); } }
      catch (error) { if (!signal.aborted) this.record(`Background reads stopped: ${error.message}`); }
    })();
  }
  async stop() { this.halt?.abort(); await this.loop; }
  /** Waits `ms`, or less when the person pressed Next for the step being run (`this.next`); resolves to whether they did. */
  async pause(ms) {
    if (this.next) return this.next.pause(ms);
    await delay(ms, undefined, { signal: this.signal });
    return false;
  }
  /** The Debug Tests dialog shows a label only as display text; an instruction alone shows as Running. `wait` is its count. */
  show(text, wait) { this.instruction(text, text, wait); }
  /** A wait's count (waits.mjs), with `shown` on screen so the last answer's text does not stay there through it. */
  counting(seconds, then, shown, upTo = false) { return countDown(seconds, then, { upTo, io: this, show: shown ? wait => this.show(shown, wait) : undefined }); }
  /** Holds `seconds` on `leg`, counting down; `then` says what the step does when the count is out. */
  async hold(leg, seconds, connection, shown, then) {
    this.set(leg, connection);
    const count = this.counting(seconds, then, shown);
    await this.pause(seconds * 1000);
    count.end();
  }
  /** The first read from now on that passes `test`, or null after `seconds`, counting down the longest time left. */
  async until(test, seconds, shown, then) {
    const count = this.counting(seconds, then, shown, true);
    const from = this.samples.length, end = Date.now() + seconds * 1000;
    for (;;) {
      const hit = this.samples.slice(from).find(test);
      if (hit || Date.now() > end || this.next?.moved()) { count.end(); return hit ?? null; }
      await this.pause(250);
    }
  }
}
const onCable = sample => sample.connection === 'cable' && sample.quest === 'usb';

/**
 * Presses Play on the headset and reads only whether the panel reached the Quest over `connection` ("Running on ... over
 * ...") or ended the run with its reason. An admitted run is kept `holdS` seconds, then stopped.
 */
async function tryPlay({ run, api, readings, times, ask }, connection, holdS = 0, whileRunning = null) {
  await run.stopAny();
  let view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  if (view.platform !== 'headset') view = await run.runOnDesktop(view, 'headset');
  const before = await run.state(), outcome = { admitted: false, reason: null, ended: null, lines: [] };
  const ours = state => state.projectId === run.project.id && Number.isFinite(state.startedMs) && state.startedMs !== before.startedMs;
  try {
    const job = await api(run.port, 'POST', `/api/projects/${run.id}/headset-run`, { receipt: view.receipt, mode: 'dev', connection }, 600000);
    run.started = true; run.startedMs = null;
    const answering = readings.counting(times.playAnswerS, 'No answer. Ending this Play.', null, true);
    for (const end = Date.now() + times.playAnswerS * 1000; ; await readings.pause(500)) {
      if (readings.next?.moved()) { outcome.reason = 'the person moved on before the panel reached the Quest'; break; }
      const { state, log } = await api(run.port, 'GET', '/api/run');
      if (ours(state)) { run.startedMs = state.startedMs; outcome.lines = log; }
      if (ours(state) && transportSteps(log).reached?.over === connection) { outcome.admitted = true; break; }
      if (ours(state) && state.phase === 'idle') { outcome.reason = state.warning ?? 'the run ended without a reason'; break; }
      if (Number.isSafeInteger(job?.id) && state.phase === 'idle') {
        const status = await api(run.port, 'GET', `/api/jobs/${job.id}`);
        if (['failed', 'cancelled'].includes(status.state)) { outcome.reason = status.error ?? status.state; break; }
      }
      if (Date.now() > end) { outcome.reason = `the panel neither reached the Quest nor gave a reason within ${times.playAnswerS} s`; break; }
    }
    answering.end();
    const held = readings.counting(outcome.admitted ? holdS : 0, whileRunning ? 'Keeping the app open.' : 'Stopping the app.');
    for (const end = Date.now() + holdS * 1000; outcome.admitted && Date.now() < end && !readings.next?.moved(); await readings.pause(1000)) {
      const { state, log } = await api(run.port, 'GET', '/api/run');
      outcome.lines = ours(state) ? log : outcome.lines;
      if (!ours(state) || state.phase === 'idle') { outcome.ended = state.warning ?? 'ended'; break; }
    }
    held.end();
    if (outcome.admitted && !outcome.ended && whileRunning && !readings.next?.moved()) outcome.during = await whileRunning({ run, api, readings, times, ask });
  } catch (error) {
    if (readings.signal?.aborted) throw error;
    outcome.reason = error.message;
  } finally {
    const state = await run.state();
    if (run.started && ours(state) && state.phase !== 'idle') await run.stopRun();
    run.started = false;
  }
  for (const line of outcome.lines.filter(line => line.startsWith('[panel]'))) run.log.record(`${connection} Play: ${line}`);
  readings.record(`${connection === 'cable' ? 'Cable' : 'WiFi'} Play: ${outcome.admitted ? `the panel reached the Quest over ${connection === 'cable' ? 'the cable' : 'Wi-Fi'}${outcome.ended ? `, then the run ended (${outcome.ended})` : ''}` : `refused: ${outcome.reason}`}.`);
  return outcome;
}

// The Cable look: the app is open, the Quest sleeps (by itself or by the panel's keyevent), and the wearer puts the headset on
// and says whether the app draws. Whether it drew and whether Enter was asked is read from the panel, not from the answer.
async function appAfterSleep({ run, api, readings, times, ask }) {
  const sleep = await readings.toSleep('app asleep', undefined, 'Cable: app open, waiting for sleep');
  if (readings.next?.moved()) return null;
  readings.show('Put on the headset');
  readings.set('app awake');
  const asked = Date.now(), seen = { drew: false, enterNeeded: false, ended: false, drewAfterS: null, sleep, said: null };
  seen.said = await readings.worn(run, () => ask('Put on the headset. Is the app drawing?', YES_NO));
  const count = readings.counting(times.legS, 'No frame yet. Stopping the app.', 'Cable: headset on', true);
  for (;;) {
    const { state } = await api(run.port, 'GET', '/api/run');
    if (state.headset?.enterBlocked) seen.enterNeeded = true;
    if (state.phase === 'idle') { seen.ended = true; break; }
    if (state.headset?.frameReady && state.headset.stage === 'immersive') { seen.drew = true; seen.drewAfterS = Math.round((Date.now() - asked) / 100) / 10; break; }
    if (Date.now() > asked + times.legS * 1000 || readings.next?.moved()) break;
    await readings.pause(500);
  }
  count.end();
  readings.record(`Cable Play, headset asleep then worn: you answered ${seen.said}; the app ${seen.drew ? `drew ${seen.drewAfterS} s after the answer` : seen.ended ? 'ended' : `did not draw within ${times.legS} s`}${seen.enterNeeded ? '; the panel asked for Enter in the headset' : ''}.`);
  return seen;
}

/** The facts the cable recovery plan asks for at a point in time, read without changing anything. */
async function snapshot({ run, readings, readers }, label) {
  const [version, server, inventory, pnp, state] = await Promise.all([readers.version(), readers.server(), readings.inventory(), readers.pnp(), run.state()]);
  readings.record(`${label}: ${adbVersion(version)}; ADB server process ${server ?? 'not listening'}; Run ${state.phase}; selected transport ${readings.connection === 'cable' ? 'Cable' : 'WiFi'} (the check reads it as the Run card does once it is chosen).`);
  readings.record(`${label}: adb devices: ${inventory ? describeInventory(inventory) : 'unreadable'}.`);
  readings.record(`${label}: ${describePnp(pnp)}; ADB interface ${adbInterface(pnp)}.`);
  return { inventory, pnp };
}

async function cableStep(ctx, plays, sources) {
  const { readings, step, run, times } = ctx;
  step('Cable: idle, sleep, wake, Play and the app after sleep, read every 3 s.');
  // The Quest is plugged in and off the head before Play (Prerequisites); a sleeping one is woken first.
  readings.set('settling', 'cable');
  const start = await readings.read({ connection: 'cable' });
  if (start.sample.badge === 'Disconnected') throw new Error('Cable reads no Quest. Plug the Quest in by USB and allow debugging, then run this again.');
  if (start.sample.badge === 'Asleep' || powerState(start.sample.power) === 'asleep') await readings.toWake('settling', 'cable', 'Cable: waking the sleeping Quest');
  await readings.hold('settling', times.lagS, 'cable', 'Cable: reading the Quest awake', 'Waiting for it to sleep.');
  await readings.hold('idle', times.idleS, undefined, 'Cable: reading the Quest idle', 'Waiting for it to sleep.');
  sources.sleep = await readings.toSleep('falling asleep', 'cable', 'Cable: waiting for sleep');
  if (!sources.sleep) throw new Error('The Quest did not fall asleep by itself or after the sleep keyevent.');
  await readings.hold('asleep', times.legS, undefined, 'Cable: reading the Quest asleep', 'Waking it over adb.');
  sources.wake = await readings.toWake('waking', 'cable', 'Cable: waking the Quest');
  if (!sources.wake) throw new Error('The Quest did not wake over adb or with the power button.');
  await readings.hold('settling', times.lagS, undefined, 'Cable: reading the Quest awake', 'Reading the Quest awake.');
  await readings.hold('awake', times.legS, undefined, 'Cable: reading the Quest awake again', 'Pressing Play over the cable.');
  readings.set('cable play');
  readings.show('Cable: Play with the cable in');
  run.note('Pressing Play over the cable. Leave the headset off.');
  plays.plugged = await tryPlay(ctx, 'cable', times.legS, appAfterSleep);
  sources.appSleep = plays.plugged.during?.sleep;
  sources.drewIn = plays.plugged.during?.drew ? 'the app drew (XR Build Dev)' : null;
  const cable = readings.samples.filter(sample => sample.connection === 'cable'), plugged = cable.filter(sample => PLUGGED_LEGS.includes(sample.leg));
  ctx.reading({ label: 'Quest connection', step: 'cable', reads: plugged.length, disconnected: plugged.filter(sample => sample.badge === 'Disconnected').length,
    drops: drops(cable), failed: plugged.filter(sample => sample.badge === 'Read failed').length,
    asleepAwake: cable.filter(sample => AWAKE_LEGS.includes(sample.leg) && /^awake(?:\/|$)/.test(sample.power ?? '') && sample.badge === 'Asleep').length,
    asleepDark: cable.filter(sample => sample.leg === 'asleep' && sample.badge === 'Asleep').length, darkReads: cable.filter(sample => sample.leg === 'asleep').length,
    playPlugged: plays.plugged.admitted, appDrewAfterOff: plays.plugged.during?.drew ?? null, enterNeeded: plays.plugged.during?.enterNeeded ?? null,
    sleepBy: sources.sleep, wakeBy: sources.wake, wornS: Math.round((readings.wornMs ?? 0) / 1000) });
}

/** Watches one Wi-Fi Play's run log for the wait and the answer, and asks for the power button after a long wait. */
function watchWifiPlay({ run, api, readings, instruction, times }, previous) {
  const seen = { lines: [], waitedAt: null, reachedAt: null, promptedAt: null, begunAt: Date.now() };
  let count = null;
  const halt = new AbortController(), signal = readings.signal ? AbortSignal.any([halt.signal, readings.signal]) : halt.signal;
  const loop = (async () => {
    try {
      while (!signal.aborted) {
        const { state, log } = await api(run.port, 'GET', '/api/run').catch(() => ({ state: {}, log: [] }));
        if (state.projectId === run.project.id && Number.isFinite(state.startedMs) && state.startedMs !== previous.startedMs) {
          const steps = transportSteps(seen.lines = log);
          if (steps.waited && !seen.waitedAt) { seen.waitedAt = Date.now(); count = readings.counting(times.wifiAloneS, 'No answer yet. Your turn next.', null, true); readings.record('WiFi Play: waiting for the Quest to answer over Wi-Fi.'); }
          if (steps.reached && !seen.reachedAt) { seen.reachedAt = Date.now(); count?.end(); readings.record(`WiFi Play: the Quest answered over ${steps.reached.over === 'wifi' ? 'Wi-Fi' : 'the cable'}.`); }
          if (seen.waitedAt && !seen.reachedAt && !seen.promptedAt && Date.now() - seen.waitedAt > times.wifiAloneS * 1000) {
            seen.promptedAt = Date.now();
            // An instruction, not a question: Play may reach the Quest at any moment and ask its own Enter question.
            const text = 'Play is still waiting for the Quest over Wi-Fi. Press the headset\'s power button once, without putting it on.';
            instruction(text, 'Press the Quest’s power button once. Leave it off your head.'); run.note(text);
          }
        }
        await delay(1000, undefined, { signal });
      }
    } catch (error) { if (!signal.aborted) readings.record(`WiFi Play watch stopped: ${error.message}`); }
  })();
  return { seen, stop: async () => { halt.abort(); await loop; count?.end(); } };
}

function answeredBy(seen) {
  if (!seen.reachedAt) return 'it never answered';
  const into = Math.round((seen.reachedAt - (seen.waitedAt ?? seen.begunAt)) / 1000);
  return seen.promptedAt && seen.reachedAt > seen.promptedAt ? `it answered ${into} s into the wait, after the check asked for one power-button press` : `it answered by itself ${into} s into the wait`;
}

async function wifiStep(ctx, plays, sources) {
  const { readings, step, ask, run, times } = ctx;
  step('Checking the Wi-Fi connection', undefined, 'Checking the Wi-Fi connection');
  readings.set('wifi check', 'wifi');
  const { status } = await readings.read({ connection: 'wifi' });
  // The Quest is plugged in before Play (Prerequisites), so a Quest this PC does not remember over Wi-Fi is set up through the cable.
  if (!(status?.quest?.transport === 'wifi' || status?.waiting)) {
    readings.set('wifi setup', 'wifi');
    readings.show('Keep the USB cable connected for Wi-Fi setup');
    const setup = await tryPlay(ctx, 'wifi');
    if (!setup.admitted) throw new Error(`The Wi-Fi setup Play did not reach the Quest: ${setup.reason}`);
  }
  let evidence = null, watch = null, lane = null, error = null, wearer = null, unworn = null, gone = null;
  try {
    const result = await run.runOnHeadset('wifi', times.legS, run.headsetSource, async () => {
      // The app has drawn its first frame and nobody wears the headset: read it every second for `unwornS`.
      unworn = await unwornReadings(ctx);
      wearer = await readings.worn(run, () => ask('Put on the headset. Is the app drawing?', YES_NO));
    }, {
      reload: false, tolerateEnd: true, waiting: true, offHead: true, next: readings.next ?? undefined, drawn: 'Connection: Wi-Fi', evidence: drawn => { evidence = drawn; },
      beforeStart: async () => {
        readings.set('unplugging', 'wifi');
        const asked = Date.now();
        gone = await untilUnplugged(ctx);
        readings.record(gone ? `Unplug: Cable read Disconnected ${Math.round((Date.now() - asked) / 1000)} s after the instruction.` : `Unplug: Cable still read a Quest ${times.unplugS} s after the instruction.`);
        if (!gone) throw new Error('The USB cable did not read as unplugged.');
        readings.set('unplugged', 'wifi');
        readings.show('Checking that cable Play is blocked');
        plays.unplugged = await tryPlay(ctx, 'cable');
        sources.sleep = await readings.toSleep('wifi asleep', 'wifi', 'Wi-Fi: waiting for sleep');
        if (!sources.sleep) throw new Error('The Quest did not fall asleep over Wi-Fi by itself or after the sleep keyevent.');
        readings.set('wifi play', 'wifi');
        watch = watchWifiPlay(ctx, await run.state());
      },
    });
    lane = result.lane;
  } catch (failure) {
    if (readings.signal?.aborted) throw failure;
    error = failure.message;
  } finally { await watch?.stop(); }
  // The replug: the panel sees Cable read Connected again.
  let back = null;
  if (gone) {
    readings.set('replugging', 'cable');
    const asked = Date.now();
    back = await readings.untilCable(sample => sample.quest === 'usb', times.replugS, RECONNECT_USB, 'USB is still disconnected');
    if (back) readings.record(`Replug: Cable read Connected ${Math.round((Date.now() - asked) / 1000)} s after the instruction.`);
    else {
      const { inventory, pnp } = await snapshot(ctx, 'Replug miss');
      readings.record(`Replug: Cable still Disconnected ${times.replugS} s after the instruction. ${inventory ? classifyMiss(inventory, pnp).why : 'adb could not be read.'}`);
    }
  }
  const seen = watch?.seen ?? { lines: [] }, attempt = wakeAttempt(evidence?.lines ?? [], evidence?.afterStop ?? []), steps = transportSteps(seen.lines);
  Object.assign(sources, { unworn, lane });
  const found = { steps, answeredBy: answeredBy(seen), attempt, lane, error, wearer, unplugged: !!gone, replugged: !!back };
  ctx.reading({ label: 'Quest connection', step: 'wifi', waited: steps.waited, woke: attempt.qualified, asleep: attempt.asleep, opened: !!lane,
    lane, wearer: isYes(wearer) ? true : wearer === 'No' ? false : null, enterNeeded: attempt.entry === null ? null : attempt.entry === 'manual', stopped: !!error, unplugged: !!gone, replugged: !!back,
    sleepBy: sources.sleep ?? null, unwornLease: unworn?.lease ?? null, unwornReads: unworn?.reads ?? null, wornS: Math.round((readings.wornMs ?? 0) / 1000) });
  return found;
}

/** The unplug: the panel reads Cable until it says Disconnected; with adb unreadable it asks. Resolves to whether the cable is out. */
async function untilUnplugged(ctx) {
  const { readings, ask, times } = ctx;
  const first = await readings.read({ connection: 'cable' });
  if (first.inventory === null) return isYes(await ask('Is the USB cable unplugged from the Quest?', YES_NO));
  const hit = await readings.untilCable(sample => sample.badge === 'Disconnected', times.unplugS, UNPLUG_USB, 'USB is still connected');
  return !!hit;
}

/** The app's first `unwornS` seconds with nobody wearing it: the run's phase, its frame lease and the Quest's power, every second. */
async function unwornReadings({ run, api, readings, times }) {
  readings.set('unworn', 'wifi');
  const begun = Date.now(), found = { seconds: times.unwornS, reads: 0, lease: 0, phase: 'running', endedAtS: null, power: [] };
  const count = readings.counting(times.unwornS, 'Put on the headset', 'Leave the headset off');
  for (;;) {
    const { state } = await api(run.port, 'GET', '/api/run').catch(() => ({ state: {} }));
    const power = await readings.powerOf('wifi');
    found.reads++;
    if (state.headset?.frameReady) found.lease++;
    found.phase = state.phase ?? found.phase;
    if (power && !found.power.includes(power)) found.power.push(power);
    readings.record(`[unworn] run ${state.phase ?? 'unreadable'}, frame lease ${state.headset?.frameReady ? 'current' : 'lapsed'}, power ${power ?? 'unreadable'}`);
    if (state.phase && state.phase !== 'running') { found.endedAtS = Math.round((Date.now() - begun) / 1000); break; }
    if (Date.now() - begun >= times.unwornS * 1000 || readings.next?.moved()) break;
    await readings.pause(1000);
  }
  count.end();
  found.seconds = Math.min(times.unwornS, Math.round((Date.now() - begun) / 1000));
  return found;
}

async function recoveryRound(ctx, round) {
  const { readings, instruction, times } = ctx;
  readings.set(round > 1 ? 'restarting' : 'baseline', 'cable');
  const ready = await readings.until(onCable, round > 1 ? times.restartS : times.legS, round > 1 ? 'Recovery: restarting' : 'Recovery: Cable', 'No Cable yet. Reading the PC.');
  if (ready && round > 1) readings.set('baseline');
  // Before any command that can change the transport, so a later miss can be told from one that was already there.
  await snapshot(ctx, `Baseline${round > 1 ? ' after the restart' : ''}`);
  let play = { admitted: false, lines: [] }, connectedBy = null;
  if (ready) {
    const beforeSelect = await readings.inventory();
    await readings.hold('wifi selected', 3 * times.pollMs / 1000, 'wifi', 'Recovery: WiFi selected', 'Pressing WiFi Play.');
    const afterSelect = await readings.inventory();
    const wifiRows = inventory => inventory?.rows.filter(row => row.transport === 'wifi' && row.state === 'device').length ?? 0;
    readings.record(`Selecting WiFi (reads only): adb before ${beforeSelect ? describeInventory(beforeSelect) : 'unreadable'}; after ${afterSelect ? describeInventory(afterSelect) : 'unreadable'}${wifiRows(afterSelect) > wifiRows(beforeSelect) ? '. The WiFi reads connected adb to the remembered Quest' : ''}.`);
    instruction('Recovery: WiFi Play with the cable in, then back to Cable. Leave the headset off.');
    readings.set('wifi play', 'wifi');
    play = await tryPlay(ctx, 'wifi', times.legS);
    readings.set('cable selected', 'cable');
    const fresh = await readings.read({ connection: 'cable', fresh: true });
    if (onCable(fresh.sample)) connectedBy = 'at the fresh read that choosing Cable makes';
    else {
      const hit = await readings.until(onCable, times.settleS, 'Recovery: back to Cable', 'No Cable yet. Reading the PC.');
      if (hit) connectedBy = `${Math.round(hit.t - fresh.sample.t)} s after choosing Cable, by the 3-second reads`;
    }
  }
  const steps = transportSteps(play.lines);
  readings.record(`WiFi Play with the cable in ${!ready ? 'was not pressed: Cable did not read Connected before it' : steps.tcpip ? 'turned on ADB over Wi-Fi through the cable, which restarts the Quest\'s adbd' : 'found ADB over Wi-Fi already on, so the Quest\'s adbd did not restart'}.`);
  if (connectedBy) { readings.record(`Cable read Connected ${connectedBy}.`); return { played: true, tcpip: steps.tcpip, miss: null, connectedBy }; }
  // A miss: classify it before anything tries to recover it.
  const at = await snapshot(ctx, 'Miss');
  const miss = at.inventory ? classifyMiss(at.inventory, at.pnp) : { kind: 'unknown', why: 'adb could not be read, so the miss cannot be placed.' };
  readings.record(`Miss: Cable read Disconnected ${ready ? `for ${times.settleS} s after WiFi` : `for ${times.legS} s before WiFi`} with the cable in. ${miss.kind}: ${miss.why}`);
  instruction('Recovery: pressing the Disconnected badge, as its refresh button does.');
  const usb = at.inventory?.rows.filter(row => row.transport === 'usb') ?? [];
  const eligible = usb.length === 1 && usb[0].state === 'offline';
  const pressed = await readings.read({ press: true, leg: 'after press' });
  readings.record(`Disconnected press: before it adb showed ${eligible ? 'one offline USB row, so the panel may reconnect that transport' : 'no single offline USB row, so the press could only read again'}; it answered ${pressed.sample.badge}; adb after: ${pressed.inventory ? describeInventory(pressed.inventory) : 'unreadable'}.`);
  readings.set('after press', 'cable');
  let recovered = onCable(pressed.sample) ? `by the Disconnected press (${eligible ? 'a reconnect of the offline transport was possible' : 'a fresh read'})` : null;
  if (!recovered) { const hit = await readings.until(onCable, times.legS, 'Recovery: after the press', 'Pressing Play over the cable.'); if (hit) recovered = `${Math.round(hit.t - pressed.sample.t)} s after the Disconnected press`; }
  const playAfter = await tryPlay(ctx, 'cable');
  const wifiAfter = await readings.read({ connection: 'wifi', leg: 'after press' });
  readings.record(`After the press: Cable Play ${playAfter.admitted ? 'reached the Quest' : `was refused (${playAfter.reason})`}; WiFi read ${wifiAfter.sample.badge}.`);
  if (!recovered) {
    readings.set('replugging', 'cable');
    const back = await readings.untilCable(sample => sample.quest === 'usb', times.replugS, 'Unplug the USB cable and plug it back in', 'Still Disconnected. Ending this step.');
    readings.record(`After replugging: Cable ${back ? `read Connected at +${back.t} s` : `still Disconnected after ${times.settleS} s`}.`);
  }
  return { played: ready, tcpip: steps.tcpip, miss, recovered, recoveredBy: recovered ? (onCable(pressed.sample) ? 'press' : 'after press') : null, playAfter: playAfter.admitted };
}

async function recoveryStep(ctx) {
  ctx.step('Recovery: Cable to WiFi and back to Cable with the cable left in, then the Disconnected press if Cable misses.');
  const found = await recoveryRound(ctx, 1);
  if (!found.tcpip && !found.miss) ctx.run.note('No restart of ADB in this run; the restart case was not measured.');
  ctx.reading({ label: 'Quest connection', step: 'recovery', tcpip: found.tcpip, miss: found.miss?.kind ?? null,
    connectedBy: found.connectedBy ? (found.connectedBy.startsWith('at the fresh read') ? 'fresh read' : 'polling') : null, recovered: found.recoveredBy ?? null, playAfter: found.playAfter ?? null });
  return found;
}

/** The check's runner: `begin(part)` says whether the person chose that part, and marks where it starts. */
export async function connectionCheck(run, { step, api, ask: answer, reading, begin, instruction, countdown, signal, advance }, { readers = null, times: given = TIMES } = {}) {
  const times = { ...TIMES, ...given };
  const adb = readers ? null : await panelAdb(run.workspace);
  if (!readers && !adb) throw new Error(ADB_MISSING);
  readers ??= machineReaders(adb);
  const readings = new Readings(run, { api, readers, signal, times, instruction, countdown }), stops = [], moves = [];
  const ctx = { run, api, readers, readings, step, ask: answer, reading, instruction, signal, times };
  const found = { samples: readings.samples, plays: {}, wifi: null, recovery: null }, sources = { cable: {}, wifi: {} };
  readings.start();
  const part = async (id, name, work) => {
    if (!begin(id)) return;
    // Next cuts short every wait of this step, Play waits included; its questions are still asked.
    const next = readings.next = movable(advance, signal);
    try { await work(); }
    catch (error) {
      if (signal?.aborted) throw error;
      stops.push(`${name} stopped: ${error.message}`);
      readings.record(`${name} stopped: ${error.message}`);
      reading({ label: 'Quest connection', step: id, stopped: true });
    } finally {
      next.end(); readings.next = null;
      if (next.moved()) {
        moves.push(`${name} moved on by the person: its readings are partial, not a measured pass.`);
        readings.record(`${name} moved on by the person.`);
        reading({ label: 'Quest connection', step: id, movedOn: true });
      }
    }
  };
  try {
    await part('cable', 'Cable', () => cableStep(ctx, found.plays, sources.cable));
    await part('recovery', 'Cable after Wi-Fi', async () => { found.recovery = await recoveryStep(ctx); });
    await part('wifi', 'Wi-Fi', async () => { found.wifi = await wifiStep(ctx, found.plays, sources.wifi); });
  } finally { await readings.stop(); }
  const { lines, faults } = connectionVerdicts(found);
  lines.push(...sourceLines({ cable: found.plays.plugged || sources.cable.sleep ? sources.cable : null, wifi: found.wifi ? sources.wifi : null, wornS: readings.wornMs === undefined ? null : Math.round(readings.wornMs / 1000) }));
  // Each answer under the step that reads it, so each step shows its own result.
  const stepOf = text => /^Wi-Fi Play/.test(text) ? 'wifi' : /^Cable back after Wi-Fi/.test(text) ? 'recovery' : 'cable';
  return { phases: [], results: [...lines, ...stops, ...moves], faults: faults.map(text => ({ part: stepOf(text), text })) };
}
