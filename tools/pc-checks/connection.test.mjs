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
import { preparationFor } from './parts.mjs';
import { runsStep } from './splits.mjs';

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
    'Asleep only when asleep: no. Asleep in 1 read while awake, first +18.3 s in awake. Asleep in 1 of 2 reads while asleep, first +15.3 s.',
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
// the Disconnected press reconnects it. `wifi`: this PC already reaches the Quest over Wi-Fi. `sleeps` and `wakes` say what
// puts the Quest to sleep and wakes it: 'adb' (the keyevents), 'putOn' (Meta's broadcast), 'button' (the person's press) or 'none'.
// The person's unplug and replug happen when the screen asks for them, as a person would do them.
function standIn({ wifi = false, sleeps = 'adb', wakes = 'adb', readable = true } = {}) {
  const quest = { usb: 'device', wifi, power: 'awake', headset: { stage: 'immersive', frameReady: true } }, log = [], requests = [], readings = [], questions = [], shown = [];
  let state = { phase: 'idle', projectId: 'pc-headset-1', startedMs: 1 }, runLog = [];
  const cable = () => quest.usb === 'device' ? { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb', asleep: quest.power === 'asleep' }, reason: null, problem: false }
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
    note: text => log.push(text), state: async () => state, stopAny: async () => {}, stopRun: async () => { state = { ...state, phase: 'idle' }; },
    runOnHeadset: async (connection, seconds, source, drawn, { beforeStart }) => { await beforeStart(); state = { ...state, phase: 'running', headset: quest.headset }; await drawn(); return { lane: 'XR Build Dev' }; } };
  const sent = [];
  const readers = {
    devices: async () => readable ? devices(...(quest.usb ? [usbRow(quest.usb)] : []), ...(quest.wifi ? [wifiRow] : [])) : null,
    power: async () => quest.power === 'asleep' ? 'mWakefulness=Asleep\r\n  VrPowerState: SLEEP' : 'POWER MANAGER (dumpsys power)\r\nmWakefulness=Awake\r\n  VrPowerState: RUNNING',
    sleep: async () => { sent.push('sleep'); if (sleeps === 'adb') quest.power = 'asleep'; return ''; },
    wake: async () => { sent.push('wake'); if (wakes === 'adb') quest.power = 'awake'; return ''; },
    putOn: async () => { sent.push('putOn'); if (wakes === 'putOn') quest.power = 'awake'; return ''; },
    handBack: async () => { sent.push('handBack'); return ''; },
    version: async () => 'Android Debug Bridge version 1.0.41\nVersion 35.0.2-12147458\nInstalled as C:\\Android\\platform-tools\\adb.exe\nRunning on Windows 10.0.26100\n',
    server: async () => 4242, pnp: async () => readPnp(PLUGGED_PNP),
  };
  const instruction = text => {
    shown.push(text);
    if (text.startsWith('Unplug the USB cable from the Quest')) quest.usb = null;
    if (text.startsWith('Wi-Fi: plug the USB cable back')) quest.usb = 'device';
    if (/power button/.test(text) && wakes === 'button') quest.power = 'awake';
    if (text.startsWith('Put on the headset')) quest.power = 'awake';
  };
  const io = { api, step: () => {}, instruction, begin: part => part === 'recovery', reading: value => readings.push(value),
    ask: async (question, choices) => { questions.push(question); return choices[0]; } };
  return { run, readers, io, log, requests, readings, questions, quest, sent, shown };
}
const TIMES = { pollMs: 20, readMs: 1000, idleS: 0.2, offS: 0, legS: 1, settleS: 1, restartS: 2, playAnswerS: 5, wifiAloneS: 2, lagS: 0.05, sleepS: 0.3, wakeS: 0.5, buttonS: 2, unwornS: 1, unplugS: 5, replugS: 5 };

test('a Cable miss after Wi-Fi is placed before the Disconnected press, which then brings Cable back without a replug', { timeout: 30000 }, async () => {
  const { run, readers, io, log, requests, readings, questions } = standIn();
  const { results } = await connectionCheck(run, io, { readers, times: TIMES });
  const text = log.join('\n'), at = pattern => log.findIndex(line => pattern.test(line));
  const order = [/Baseline: adb devices: USB 1 device/, /WiFi Play: the panel reached the Quest over Wi-Fi/, /Miss: Cable read Disconnected .*adb: Windows had the Quest's ADB interface while ADB listed it offline/, /Disconnected press: before it adb showed one offline USB row/].map(at);
  assert.ok(order.every((index, i) => index >= 0 && (i === 0 || index > order[i - 1])), `log order ${order}:\n${text}`);
  assert.ok(requests.indexOf('POST /api/headset/device/refresh') > requests.indexOf('GET /api/headset/device?connection=cable&fresh=1'), 'the press comes after the fresh read choosing Cable makes');
  assert.ok(results.some(line => /^Cable back after Wi-Fi without replugging: yes, by the Disconnected press/.test(line)), results.join('\n'));
  assert.deepEqual(readings, [{ label: 'Quest connection', step: 'recovery', tcpip: true, miss: 'adb', connectedBy: null, recovered: 'press', playAfter: true }]);
  assert.deepEqual(questions, [], 'the step asks the person nothing');
  assert.doesNotMatch(text, /2G0YC1ZF8K03EY|192\.168\.1\.42/);
});

test('Next in a Quest connection step cuts its waits short and names the step as moved on', { timeout: 30000 }, async () => {
  const { run, readers, io, readings } = standIn();
  const press = new AbortController();
  const started = Date.now();
  const { results } = await connectionCheck(run, { ...io, advance: () => ({ signal: press.signal, end() {} }), instruction: () => press.abort() }, { readers, times: { ...TIMES, legS: 600, settleS: 600, restartS: 600, playAnswerS: 600, wifiAloneS: 600 } });
  assert.ok(Date.now() - started < 20000, 'the 600 s waits were cut short');
  assert.ok(results.includes('Cable after Wi-Fi moved on by the person: its readings are partial, not a measured pass.'), results.join('\n'));
  assert.deepEqual(readings.at(-1), { label: 'Quest connection', step: 'recovery', movedOn: true });
});

const allSteps = standing => connectionCheck(standing.run, { ...standing.io, begin: () => true }, { readers: standing.readers, times: TIMES });

test('All steps ask the person only for the two looks: the panel sleeps and wakes the Quest, and the unplug and replug are read', { timeout: 60000 }, async () => {
  const standing = standIn({ wifi: true }), { results } = await allSteps(standing);
  assert.deepEqual(standing.questions, ['Put on the headset. Is the app drawing?', 'Put on the headset. Is the app drawing, with no browser asking for Enter?']);
  assert.ok(standing.shown.includes('Unplug the USB cable from the Quest') && standing.shown.includes('Wi-Fi: plug the USB cable back into the Quest'));
  assert.ok(standing.sent.includes('sleep') && standing.sent.includes('wake'), `adb sent ${standing.sent}`);
  const text = results.join('\n');
  assert.match(text, /Quest sleep: .*by adb keyevent/);
  assert.match(text, /Quest wake \(Cable\): by the wake keyevent/);
  assert.match(text, /Worn: \d+:\d\d of the 5:00 allowed\./);
  assert.match(standing.log.join('\n'), /\[unworn\] run /, 'the unworn app is read every second');
  assert.match(standing.log.join('\n'), /Unplug: Cable read Disconnected/);
  assert.match(standing.log.join('\n'), /Replug: Cable read Connected/);
});

test('a Quest that adb cannot wake is woken by the put-on broadcast, and then by the power button the person presses', { timeout: 60000 }, async () => {
  const broadcast = standIn({ wakes: 'putOn' });
  const one = await connectionCheck(broadcast.run, { ...broadcast.io, begin: part => part === 'cable' }, { readers: broadcast.readers, times: TIMES });
  assert.ok(broadcast.sent.includes('putOn') && broadcast.sent.includes('handBack'), `adb sent ${broadcast.sent}`);
  assert.match(one.results.join('\n'), /Quest wake \(Cable\): by the put-on broadcast/);
  const button = standIn({ wakes: 'button' });
  const two = await connectionCheck(button.run, { ...button.io, begin: part => part === 'cable' }, { readers: button.readers, times: TIMES });
  assert.ok(button.shown.some(text => /power button/.test(text)), 'the press is asked only after adb failed');
  assert.match(two.results.join('\n'), /Quest wake \(Cable\): by the power button/);
});

test('a Quest that never sleeps ends the Cable step with its reason', { timeout: 30000 }, async () => {
  const standing = standIn({ sleeps: 'none' });
  const { results } = await connectionCheck(standing.run, { ...standing.io, begin: part => part === 'cable' }, { readers: standing.readers, times: TIMES });
  assert.ok(results.some(line => /Cable stopped: The Quest did not fall asleep/.test(line)), results.join('\n'));
});

test('with adb unreadable the unplug is asked as Yes or No, and the panel asks nothing when it can read it', { timeout: 60000 }, async () => {
  const blind = standIn({ wifi: true, readable: false });
  await connectionCheck(blind.run, { ...blind.io, begin: part => part === 'wifi' }, { readers: blind.readers, times: TIMES }).catch(() => {});
  assert.ok(blind.questions.includes('Is the USB cable unplugged from the Quest?'), blind.questions.join('\n'));
  const seeing = standIn({ wifi: true });
  await connectionCheck(seeing.run, { ...seeing.io, begin: part => part === 'wifi' }, { readers: seeing.readers, times: TIMES });
  assert.equal(seeing.questions.includes('Is the USB cable unplugged from the Quest?'), false);
});

// The Debug dialog's dots (substeps.mjs): one row for the whole test, each chosen step going through its real sequence.
// All steps of a split test begins only the steps it runs, as the engine's begin does (splits.mjs).
async function substepRun(check, part, standing) {
  const { run, readers, io } = standing;
  const watch = watchSubsteps(check, { platform: 'headset', part }, { answer: async (_question, choices) => choices[0] });
  const panel = watch.direct();
  const begin = id => (part === 'all' ? runsStep(check, id) : part === id) && (panel.begin(id), true);
  await connectionCheck(run, { ...io, step: panel.say, instruction: text => { io.instruction(text); panel.say(text); }, ask: panel.ask, begin }, { readers, times: TIMES });
  return watch.verify();
}

test('each Quest connection test draws one row of dots for its steps and moves along it in order', { timeout: 60000 }, async () => {
  assert.deepEqual(await substepRun('connection', 'all', standIn({ wifi: true })), [{ part: 'cable', count: 5, reached: 5 }]);
  assert.deepEqual(await substepRun('connection-wifi', 'all', standIn({ wifi: true })), [{ part: 'recovery', count: 3, reached: 3 }, { part: 'wifi', count: 5, reached: 5 }]);
});

test('Quest connection\'s Cable after Wi-Fi reaches its press dot when Cable misses', { timeout: 30000 }, async () => {
  assert.deepEqual(await substepRun('connection-wifi', 'recovery', standIn()), [{ part: 'recovery', count: 3, reached: 3 }]);
});

test('the Cable step records whether the app drew again after the headset was off, and whether Enter was asked for', { timeout: 60000 }, async () => {
  const cableReading = async headset => {
    const standing = standIn();
    standing.quest.headset = headset;
    await connectionCheck(standing.run, { ...standing.io, begin: part => part === 'cable' }, { readers: standing.readers, times: TIMES });
    const { appDrewAfterOff, enterNeeded } = standing.readings.find(row => row.step === 'cable');
    return { appDrewAfterOff, enterNeeded };
  };
  assert.deepEqual(await cableReading({ stage: 'immersive', frameReady: true }), { appDrewAfterOff: true, enterNeeded: false });
  assert.deepEqual(await cableReading({ stage: 'enter', frameReady: false, enterBlocked: true }), { appDrewAfterOff: false, enterNeeded: true });
});

// Intent: Quest connection is split so that each test takes at most five minutes: Cable alone, and Wi-Fi with Cable after
// Wi-Fi, each with only the Prerequisites its own steps need.
test('Debug Tests offers Quest connection as two tests, Cable, and Wi-Fi with Cable after Wi-Fi', () => {
  const shown = id => { const check = catalog().find(item => item.id === id); return [check.number, check.family, check.platforms, check.parts.map(part => `${part.id}: ${part.name}`)]; };
  assert.deepEqual(shown('connection'), [22, 'connection', ['headset'], ['cable: Cable']]);
  assert.deepEqual(shown('connection-wifi'), [28, 'connection', ['headset'], ['recovery: Cable after Wi-Fi', 'wifi: Wi-Fi']]);
  assert.deepEqual(preparationFor('connection', 'headset'), ['app-copy'], 'Cable needs no Wi-Fi to the Quest');
  assert.deepEqual(preparationFor('connection-wifi', 'headset'), ['app-copy', 'quest-wifi']);
});
