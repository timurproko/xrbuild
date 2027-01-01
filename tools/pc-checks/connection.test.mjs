// Intent: the Quest connection check in Debug Tests answers, from timed readings in one log, whether a plugged-in Quest
// stays Connected, shows Asleep only when it sleeps, blocks Play only on a real unplug and comes back on Cable after Wi-Fi
// without replugging; it records whether its Wi-Fi Play restarted the Quest's ADB; and on a Cable miss it places the miss
// (panel, ADB or below ADB) before the Disconnected press tries to recover it, naming no device. A miss that does not
// recur leaves cause and recovery unverified. The check is offered by Debug Tests only, never by the console script.
// adb and panel text below is in the shapes the panel's stand-in adb and HeadsetRunTiming use; the Windows USB list is
// a real Get-PnpDevice reading of a remembered Quest 3 that was not plugged in, with instance ids cut as the check cuts them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyMiss, connectionVerdicts, describeInventory, readInventory, readPnp, transportSteps } from './connection-evidence.mjs';
import { connectionCheck } from './connection.mjs';
import { catalog } from './engine.mjs';
import { watchSubsteps } from './fixtures/substeps-watch.mjs';

const SERIAL = '2G0YC1ZF8K03EY', ADDRESS = '192.168.1.42:5555';
const usbRow = state => `${SERIAL}         ${state} usb:1-1 product:eureka model:Quest_3 device:eureka transport_id:1`;
const wifiRow = `${ADDRESS}      device product:eureka model:Quest_3 device:eureka transport_id:3`;
const devices = (...rows) => ['List of devices attached', ...rows, ''].join('\n');
const UNPLUGGED_PNP = '[{"n":"Reality Labs Composite XRSP Interface","c":"RealityLabsUsbDeviceClass","s":"Unknown","p":false,"e":45,"i":"USB\\\\VID_2833\\u0026PID_5013\\u0026MI_00"},{"n":"Reality Labs Composite Commlib Interface","c":"RealityLabsUsbDeviceClass","s":"Unknown","p":false,"e":45,"i":"USB\\\\VID_2833\\u0026PID_5013\\u0026MI_01"},{"n":"Reality Labs Composite Highwind Interface","c":"RealityLabsUsbDeviceClass","s":"Unknown","p":false,"e":45,"i":"USB\\\\VID_2833\\u0026PID_5013\\u0026MI_02"},{"n":"USB Composite Device","c":"USB","s":"Unknown","p":false,"e":45,"i":"USB\\\\VID_2833\\u0026PID_5013"},{"n":"Reality Labs Composite ADB Interface","c":"RealityLabsUsbDeviceClass","s":"Unknown","p":false,"e":45,"i":"USB\\\\VID_2833\\u0026PID_5013\\u0026MI_03"}]';
// The same functions as Windows lists them while the Quest is plugged in and working.
const PLUGGED_PNP = UNPLUGGED_PNP.replaceAll('"s":"Unknown","p":false,"e":45', '"s":"OK","p":true,"e":0');
const timing = (label, ms, took) => `[panel] [Headset timing] ${label} +${ms}ms from click${took === undefined ? '' : ` (${took}ms)`}`;

test('adb inventory is logged with each serial and address replaced by a label that stays the same through the check', () => {
  const labels = new Map();
  const first = readInventory(`${devices(usbRow('device'), wifiRow)}\n* daemon not running; starting now at tcp:5037\n* daemon started successfully\n`, labels);
  assert.equal(describeInventory(first), 'USB 1 device (Quest_3, transport 1); Wi-Fi 1 device (Quest_3, transport 3) [adb started its server for this read]');
  const later = describeInventory(readInventory(devices(usbRow('offline')), labels));
  assert.equal(later, 'USB 1 offline (Quest_3, transport 1)');
  assert.doesNotMatch(describeInventory(first) + later, /2G0YC1ZF8K03EY|192\.168\.1\.42/);
});

test('a Cable miss is placed by what ADB and Windows showed at that moment', () => {
  const at = text => readInventory(text);
  assert.equal(classifyMiss(at(devices(usbRow('device'))), readPnp(PLUGGED_PNP)).kind, 'panel', 'a ready USB row the panel did not show');
  assert.equal(classifyMiss(at(devices(usbRow('offline'), wifiRow)), readPnp(PLUGGED_PNP)).kind, 'adb', 'Windows has the ADB interface, ADB lists it offline');
  assert.equal(classifyMiss(at(devices()), readPnp(PLUGGED_PNP)).kind, 'adb', 'Windows has the ADB interface, ADB lists nothing');
  assert.equal(classifyMiss(at(devices()), readPnp(UNPLUGGED_PNP)).kind, 'windows', 'Windows remembers the Quest but has no ADB interface now');
  assert.equal(classifyMiss(at(devices(usbRow('unauthorized'))), readPnp(PLUGGED_PNP)).kind, 'debugging');
  assert.equal(classifyMiss(at(devices()), readPnp(null)).kind, 'unknown', 'an unread Windows list places nothing');
});

test('the run log shows whether a Wi-Fi Play turned on ADB over Wi-Fi through the cable or found it on, and whether it waited', () => {
  const restarted = transportSteps([timing('Android device inventory', 812, 40), timing('read wireless interface over USB', 905, 90),
    '[panel] Turning on ADB over Wi-Fi through the cable', timing('enable Wi-Fi ADB over USB', 1210, 300), '[panel] Running on Meta Quest 3 over Wi-Fi']);
  assert.deepEqual([restarted.tcpip, restarted.waited, restarted.reached], [true, false, { name: 'Meta Quest 3', over: 'wifi' }]);
  const waited = transportSteps([timing('Wi-Fi Quest not answering', 3400), '[panel] Waiting for the Quest to answer over Wi-Fi',
    timing('reconnect remembered Wi-Fi', 9400, 3001), '[panel] Running on Meta Quest 3 over Wi-Fi']);
  assert.deepEqual([waited.tcpip, waited.waited, waited.remembered], [false, true, true]);
});

const read = (t, leg, badge, power = null) => ({ t, leg, connection: 'cable', badge, quest: badge === 'Connected' || badge === 'Asleep' ? 'usb' : null, power });

test('the answers name a drop while plugged in, Asleep while awake, a refused Play and a miss that did not recur', () => {
  const samples = [read(3.1, 'idle', 'Connected', 'awake/running'), read(6.1, 'idle', 'Disconnected'), read(9.2, 'idle', 'Connected', 'awake/running'),
    read(12.2, 'asleep', 'Connected', 'awake/running'), read(15.3, 'asleep', 'Asleep', 'asleep/sleep'), read(18.3, 'awake', 'Asleep', 'awake/standby')];
  const plays = { plugged: { admitted: true }, unplugged: { admitted: false, reason: 'Plug in the Quest with a USB cable and turn on Developer Mode' } };
  const { lines, answers, faults } = connectionVerdicts({ samples, plays, recovery: { played: true, tcpip: false, miss: null, connectedBy: 'at the fresh read that choosing Cable makes' } });
  assert.deepEqual(answers, { stayed: false, asleepRight: false, playRight: true, recovered: null });
  // XR2-1204: each answer the readings gave as no fails the run with it; a miss that did not recur answers nothing.
  assert.deepEqual(faults, ['Stays Connected while plugged in: no.', 'Asleep only when asleep: no.']);
  assert.deepEqual(lines, [
    'Stays Connected while plugged in: no. 1 of 6 Cable reads with the cable in were Disconnected, in 1 drop, first +6.1 s in idle.',
    'Asleep only when asleep: no. Asleep in 1 read while awake, first +18.3 s in awake. Asleep in 1 of 2 reads after the screen went dark, first +15.3 s.',
    'Play blocked only on a real unplug: yes. Cable Play reached the Quest with the cable in; Cable Play was refused after the unplug: Plug in the Quest with a USB cable and turn on Developer Mode.',
    'Wi-Fi Play on a sleeping or unreachable Quest: not measured.',
    'Cable back after Wi-Fi without replugging: the miss did not recur (Cable read Connected at the fresh read that choosing Cable makes), so its cause and recovery are unverified.',
    'The Wi-Fi Play in Recovery found ADB over Wi-Fi already on, so it did not restart the Quest\'s ADB: the leg that caused the miss was not exercised.',
  ]);
});

// XR2-1204: a Cable miss after Wi-Fi that the Disconnected press did not bring back answers no, and the run fails with it.
test('a Cable miss after Wi-Fi that needed a replug answers no and fails the run', () => {
  const miss = classifyMiss(readInventory(devices(usbRow('offline'), wifiRow)), readPnp(PLUGGED_PNP));
  const { lines, faults } = connectionVerdicts({ recovery: { played: true, tcpip: true, miss, recovered: null, recoveredBy: null, playAfter: false } });
  assert.equal(lines.at(-1), `Cable back after Wi-Fi without replugging: no. Miss: ${miss.why}`);
  assert.deepEqual(faults, ['Cable back after Wi-Fi without replugging: no.']);
});

// A panel and adb that behave as the reported miss did: the Wi-Fi Play's tcpip leaves the USB transport offline until
// the Disconnected press reconnects it. `wifi`: this PC already reaches the Quest over Wi-Fi.
function standIn({ wifi = false } = {}) {
  const quest = { usb: 'device', wifi, headset: { stage: 'immersive', frameReady: true } }, log = [], requests = [], readings = [], questions = [];
  let state = { phase: 'idle', projectId: 'pc-headset-1', startedMs: 1 }, runLog = [];
  const cable = () => quest.usb === 'device' ? { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null, problem: false }
    : { tools: true, quest: null, reason: quest.usb ? `The Quest cable connection is ${quest.usb}. Check the cable and try again.` : 'Plug in the Quest with a USB cable and turn on Developer Mode', problem: !!quest.usb };
  const api = async (port, method, route, body) => {
    requests.push(`${method} ${route}`);
    if (route.startsWith('/api/headset/device?connection=cable')) return cable();
    if (route === '/api/headset/device?connection=wifi') return quest.wifi ? { tools: true, quest: { name: 'Meta Quest 3', transport: 'wifi' }, reason: null, problem: false } : cable();
    if (route === '/api/headset/device/refresh') { if (quest.usb === 'offline') quest.usb = 'device'; return cable(); }
    if (route === '/api/projects/pc-headset-1/portable-run') return { platform: 'headset', receipt: { platform: 'headset', revision: 'r1' } };
    if (route === '/api/projects/pc-headset-1/headset-run') {
      state = { phase: 'starting', projectId: 'pc-headset-1', startedMs: state.startedMs + 1 };
      if (body.connection === 'wifi') {
        runLog = [timing('read wireless interface over USB', 905, 90), '[panel] Turning on ADB over Wi-Fi through the cable', timing('enable Wi-Fi ADB over USB', 1210, 300), '[panel] Running on Meta Quest 3 over Wi-Fi'];
        Object.assign(quest, { usb: 'offline', wifi: true });
      } else if (quest.usb === 'device') { runLog = ['[panel] Running on Meta Quest 3 over the cable']; state = { ...state, get headset() { return quest.headset; } }; }
      else { runLog = []; state = { ...state, phase: 'idle', warning: cable().reason }; }
      return { url: 'http://127.0.0.1:5321/' };
    }
    if (route === '/api/run') return { state, log: runLog };
    throw new Error(`Unexpected ${method} ${route}`);
  };
  const run = { port: 5181, id: 'pc-headset-1', project: { id: 'pc-headset-1' }, started: false, startedMs: null, log: { record: line => log.push(line) },
    note: text => log.push(text), state: async () => state, stopAny: async () => {}, stopRun: async () => { state = { ...state, phase: 'idle' }; } };
  const readers = {
    devices: async () => devices(...(quest.usb ? [usbRow(quest.usb)] : []), ...(quest.wifi ? [wifiRow] : [])),
    power: async () => 'POWER MANAGER (dumpsys power)\r\nmWakefulness=Awake\r\n  VrPowerState: RUNNING',
    version: async () => 'Android Debug Bridge version 1.0.41\nVersion 35.0.2-12147458\nInstalled as C:\\Android\\platform-tools\\adb.exe\nRunning on Windows 10.0.26100\n',
    server: async () => 4242, pnp: async () => readPnp(PLUGGED_PNP),
  };
  const io = { api, step: () => {}, instruction: () => {}, begin: part => part === 'recovery', reading: value => readings.push(value),
    ask: async (question, choices) => { questions.push(question); return choices[0]; } };
  return { run, readers, io, log, requests, readings, questions, quest };
}

test('a Cable miss after Wi-Fi is placed before the Disconnected press, which then brings Cable back without a replug', { timeout: 30000 }, async () => {
  const { run, readers, io, log, requests, readings, questions } = standIn();
  const times = { pollMs: 20, readMs: 1000, idleS: 0.2, offS: 0, legS: 1, settleS: 1, restartS: 2, playAnswerS: 5, wifiAloneS: 2, lagS: 0.05 };
  const { results } = await connectionCheck(run, io, { readers, times });
  const text = log.join('\n'), at = pattern => log.findIndex(line => pattern.test(line));
  const order = [/Baseline: adb devices: USB 1 device/, /WiFi Play: the panel reached the Quest over Wi-Fi/, /Miss: Cable read Disconnected .*adb: Windows had the Quest's ADB interface while ADB listed it offline/, /Disconnected press: before it adb showed one offline USB row/].map(at);
  assert.ok(order.every((index, i) => index >= 0 && (i === 0 || index > order[i - 1])), `log order ${order}:\n${text}`);
  assert.ok(requests.indexOf('POST /api/headset/device/refresh') > requests.indexOf('GET /api/headset/device?connection=cable&fresh=1'), 'the press comes after the fresh read choosing Cable makes');
  assert.ok(results.includes('Cable back after Wi-Fi without replugging: yes, by the Disconnected press (a reconnect of the offline transport was possible). Miss: Windows had the Quest\'s ADB interface while ADB listed it offline: the ADB or driver path.'), results.join('\n'));
  assert.deepEqual(readings, [{ label: 'Quest connection', step: 'recovery', tcpip: true, miss: 'adb', connectedBy: null, recovered: 'press', playAfter: true }]);
  assert.equal(questions.some(question => /Unplug the USB cable, plug it back in/.test(question)), false, 'no replug was needed');
  assert.doesNotMatch(text, /2G0YC1ZF8K03EY|192\.168\.1\.42/);
});

test('Next in a Quest connection step cuts its waits short, still asks its questions and names the step as moved on', { timeout: 30000 }, async () => {
  const { run, readers, io, readings } = standIn();
  const times = { pollMs: 20, readMs: 1000, idleS: 0.2, offS: 0, legS: 600, settleS: 600, restartS: 600, playAnswerS: 600, wifiAloneS: 600, lagS: 0.05 };
  const press = new AbortController();
  const started = Date.now();
  const { results } = await connectionCheck(run, { ...io, advance: () => ({ signal: press.signal, end() {} }), ask: async (question, choices) => { press.abort(); return choices[0]; } }, { readers, times });
  assert.ok(Date.now() - started < 20000, 'the 600 s waits were cut short');
  assert.ok(results.includes('Recovery moved on by the person: its readings are partial, not a measured pass.'), results.join('\n'));
  assert.deepEqual(readings.at(-1), { label: 'Quest connection', step: 'recovery', movedOn: true });
});

// The Debug dialog's substep dots (substeps.mjs): each chosen step goes through its real sequence with the stand-in panel and
// adb, and its questions and instructions must follow its list. The Wi-Fi Play itself runs in the Headset Play lane, which
// stands in here as a lane that asks before it starts and once the app draws.
async function substepRun(chosen, standing) {
  const { run, readers, io } = standing;
  run.runOnHeadset = async (connection, seconds, source, drawn, { beforeStart }) => { await beforeStart(); await drawn(); return { lane: 'XR Build Dev' }; };
  const watch = watchSubsteps('connection', { platform: 'headset' }, { answer: async (_question, choices) => choices[0] });
  const panel = watch.direct();
  const times = { pollMs: 20, readMs: 1000, idleS: 0.2, offS: 0, legS: 1, settleS: 1, restartS: 2, playAnswerS: 5, wifiAloneS: 2, lagS: 0.05 };
  await connectionCheck(run, { ...io, step: panel.say, instruction: panel.say, ask: panel.ask, begin: part => chosen.includes(part) && (panel.begin(part), true) }, { readers, times });
  return watch.verify();
}

test('Quest connection reaches each step\'s substeps in order: the six Cable questions, then Wi-Fi\'s setup, sleep and draw questions', { timeout: 30000 }, async () => {
  assert.deepEqual(await substepRun(['cable', 'wifi'], standIn()), [{ part: 'cable', count: 6, reached: 6 }, { part: 'wifi', count: 4, reached: 4 }]);
});

test('Quest connection\'s Wi-Fi step without the setup question counts its substeps from the sleep question', { timeout: 30000 }, async () => {
  assert.deepEqual(await substepRun(['wifi'], standIn({ wifi: true })), [{ part: 'wifi', count: 3, reached: 3 }]);
});

test('Quest connection\'s Recovery reaches its first round\'s substeps in order and keeps the second round\'s to come', { timeout: 30000 }, async () => {
  // The Disconnected press brings Cable back, so no replug question follows, and the Wi-Fi Play restarted ADB, so no second round.
  assert.deepEqual(await substepRun(['recovery'], standIn()), [{ part: 'recovery', count: 3, reached: 2 }]);
});

// Intent: during each timed Cable wait the screen names the observation in progress in a few words, so the answer just
// given does not stay on screen through it, and counts the wait down with what comes when it is out (waits.mjs); the waits
// keep their lengths. The dialog shows a running step's display text, so the display text is what the test reads.
test('each answer in the Cable step is followed on screen by the Cable observation in progress and its count', { timeout: 30000 }, async () => {
  const { run, readers, io } = standIn(), shown = [];
  const times = { pollMs: 20, readMs: 1000, idleS: 0.2, offS: 0, legS: 1, settleS: 1, restartS: 2, playAnswerS: 5, wifiAloneS: 2, lagS: 0.05 };
  await connectionCheck(run, { ...io, begin: part => part === 'cable', instruction: (text, display, wait) => {
    if (wait) assert.ok(wait.until > Date.now() - 1000 && wait.until <= Date.now() + 1000, `${display} counts from its own length`);
    shown.push(wait ? `${display} | ${wait.upTo ? 'at most' : 'left'} | ${wait.then}` : display);
  }, ask: async (question, choices) => { shown.push(`? ${question}`); return choices[0]; } }, { readers, times });
  assert.deepEqual(shown, [
    '? Plug the Quest into this PC by USB. Leave it off your head and wake its screen.',
    'Cable: settling | left | Reading the Quest idle.', 'Cable: idle | left | Your turn next.',
    '? Leave the cable in. Continue when the screen goes dark.',
    'Cable: asleep | left | Your turn next.',
    '? Wake the screen without putting on the headset.',
    'Cable: settling | left | Reading the Quest awake.', 'Cable: awake | left | Pressing Play over the cable.', 'Cable: Play with the cable in',
    'Cable: headset off', '? Put on the headset, then continue.', 'Cable: headset on | at most | No frame yet. Stopping the app.',
    '? Unplug the USB cable from the Quest. Continue once it is out.',
    'Cable: unplugged | at most | Still reads a Quest. Pressing Play.', 'Cable: Play unplugged',
    '? Plug the USB cable back into the Quest. Continue once it is in.',
    'Cable: replugged | at most | Still Disconnected. Reading why.',
  ]);
});

// Asked for (XR2-1271): what a Quest sleep does to a running app's page is unproven, so the Cable step reads whether the app draws
// again after the headset was off for 10 s and whether the panel asked for Enter.
test('the Cable step records whether the app drew again after the headset was off, and whether Enter was asked for', { timeout: 30000 }, async () => {
  const times = { pollMs: 20, readMs: 1000, idleS: 0.2, offS: 0, legS: 1, settleS: 1, restartS: 2, playAnswerS: 5, wifiAloneS: 2, lagS: 0.05 };
  const cableReading = async wake => {
    const { run, readers, io, readings, quest } = standIn();
    await connectionCheck(run, { ...io, begin: part => part === 'cable', ask: async (question, choices) => { if (/Put on the headset, then continue/.test(question)) quest.headset = wake; return choices[0]; } }, { readers, times });
    const { appDrewAfterOff, enterNeeded } = readings.find(row => row.step === 'cable');
    return { appDrewAfterOff, enterNeeded };
  };
  assert.deepEqual(await cableReading({ stage: 'immersive', frameReady: true }), { appDrewAfterOff: true, enterNeeded: false });
  assert.deepEqual(await cableReading({ stage: 'enter', frameReady: false, enterBlocked: true }), { appDrewAfterOff: false, enterNeeded: true });
});

test('Debug Tests offers the Quest connection check with its three steps', () => {
  const check = catalog().find(item => item.id === 'connection');
  assert.deepEqual([check.number, check.platforms, check.parts.map(part => part.id)], [22, ['headset'], ['cable', 'recovery', 'wifi']]);
});
