// The headset run's adb handling against a stand-in Quest: which adb it uses, the status the Run tab shows, the Cable and
// Wi-Fi connections (including switching Wi-Fi on through the cable), the ports carried to the headset and the launch into XR.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { execAdb, HeadsetError, HeadsetLink, HeadsetUnreachable, headsetUnreachable, isHeadsetLaunchCrash, parseDevices, pinnedAdb, RuntimePackageLookupError, type AdbResult } from '../src/headset-adb.ts';
import { HEADSET_WIFI_FIRST, HEADSET_WIFI_WAITING } from '../ui/shared/models/headset-notices.ts';
import { HEADSET_RUNTIME_ID } from '../src/headset-runtime-gateway.ts';
import { StandInAdb, standInDevTools } from './fixtures/stand-in-adb.ts';

const link = (adb: StandInAdb | null, saved: { value: string | null } = { value: null }) => new HeadsetLink({
  run: adb?.run ?? null, hold: adb?.hold,
  wifi: { read: async () => saved.value, write: async address => { saved.value = address; } },
});
const SERIAL = '2G0YC1ZF8K03EY';

test('a real child exit 1 with empty streams is package absence, not synthesized stderr', async () => {
  const run = execAdb(process.execPath, ['-e', 'process.exit(1)', '--']);
  assert.deepEqual(await run(['-s', SERIAL, 'shell', 'pm', 'path', HEADSET_RUNTIME_ID]), { code: 1, stdout: '', stderr: '' });
  const standby = new StandInAdb(); standby.run = run;
  assert.equal(await link(standby).runtimePackage(SERIAL), null);
  await assert.rejects(link(standby).selectLaunch(SERIAL), /Meta Browser is not available/);
});

test('runtime lookup allows daemon notices, validates one package path and keeps the selected transport', async () => {
  const adb = new StandInAdb(), devices = adb.run;
  adb.quest.listening = true; adb.wifiLink = '192.168.1.42:5555';
  const notices = '* daemon not running; starting now at tcp:5037\r\n* daemon started successfully\r\n';
  adb.run = async (args, opts) => {
    const reply = await devices(args, opts);
    return args.includes(HEADSET_RUNTIME_ID) ? { ...reply, stderr: notices } : reply;
  };
  assert.equal(await link(adb).runtimePackage(adb.wifiLink), null);
  adb.runtimeInstalled = true;
  assert.match((await link(adb).runtimePackage(adb.wifiLink))!, /^\/data\/app\/.+\/base\.apk$/);
  assert.ok(adb.calls.every(call => call[1] === adb.wifiLink), 'no fallback to cable when both transports are present');
});

test('runtime lookup retries transient transport loss or timeout then accepts absence', async () => {
  const adb = new StandInAdb();
  const attempts: AdbResult[] = [
    { code: 1, stdout: '', stderr: `adb: error: device '${SERIAL}' offline` },
    { code: -1, stdout: '', stderr: '', transportFailure: 'timeout' },
    { code: 1, stdout: '', stderr: '' },
  ];
  adb.run = async (args, options) => {
    assert.deepEqual(args, ['-s', SERIAL, 'shell', 'pm', 'path', HEADSET_RUNTIME_ID]);
    assert.equal(options?.timeoutMs, 850);
    return attempts.shift()!;
  };
  assert.equal(await link(adb).runtimePackage(SERIAL), null);
  assert.equal(attempts.length, 0);
});

test('runtime lookup reports bounded, redacted failure rather than assuming an app is missing', async () => {
  const scenarios: Array<{ reply: AdbResult; attempts: number; message: RegExp }> = [
    { reply: { code: 1, stdout: '', stderr: `adb: device '${SERIAL}' not found` }, attempts: 3, message: /Quest disconnected or is offline/ },
    { reply: { code: 1, stdout: '', stderr: `adb: ${SERIAL} unauthorized` }, attempts: 1, message: /Quest debugging is not allowed/ },
    { reply: { code: 1, stdout: '', stderr: 'adb: more than one device/emulator, 192.168.1.42:5555' }, attempts: 1, message: /more than one device or transport/ },
    { reply: { code: -1, stdout: '', stderr: '', transportFailure: 'timeout' }, attempts: 3, message: /ADB timed out/ },
    { reply: { code: -1, stdout: '', stderr: '', transportFailure: 'process' }, attempts: 1, message: /Android platform-tools could not start/ },
    { reply: { code: 2, stdout: '', stderr: '' }, attempts: 1, message: /valid XR Build Dev package path \(exit 2\)/ },
    { reply: { code: 0, stdout: `package:/data/app/${SERIAL}/base.apk\npackage:/data/app/other/split.apk`, stderr: '' }, attempts: 1, message: /valid XR Build Dev package path/ },
  ];
  for (const { reply, attempts, message } of scenarios) {
    const adb = new StandInAdb(); let reads = 0;
    adb.run = async () => { reads++; return reply; };
    await assert.rejects(link(adb).runtimePackage(SERIAL), (error: Error) => message.test(error.message) && !error.message.includes(SERIAL) && !error.message.includes('192.168.1.42'));
    assert.equal(reads, attempts);
  }
});

test('adb devices -l is read for the Quest and its link (Meta VR Developer Hub session, Dec 25)', () => {
  const output = 'List of devices attached\r\n2G0YC1ZF8K03EY       device usb:1-1 product:eureka model:Quest_3 device:eureka transport_id:1\r\n192.168.1.42:5555     device product:eureka model:Quest_3 device:eureka transport_id:2\r\nemulator-5554 device product:sdk model:Pixel\r\n\r\n';
  assert.deepEqual(parseDevices(output).map(({ serial, transport, model }) => [serial, transport, model]),
    [[SERIAL, 'usb', 'Quest_3'], ['192.168.1.42:5555', 'wifi', 'Quest_3'], ['emulator-5554', 'usb', 'Pixel']]);
});

// A problem is what the Run tab shows in the open: the captain's Quest, connected in Developer Hub, read only
// "No Quest connected" while the reason (no adb installed) sat in a tooltip (Dec 25).
test('the status names the one Quest, or says why none can run and whether that is a problem to fix', async () => {
  const adb = new StandInAdb();
  assert.deepEqual(await link(adb).status('cable'), { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null, problem: false });
  adb.quest.state = 'unauthorized';
  const asking = await link(adb).status('cable');
  assert.match(asking.reason!, /allow USB debugging \(it shows unauthorized\)/); assert.equal(asking.problem, true);
  adb.quest.cable = null;
  const none = await link(adb).status('cable');
  assert.equal(none.quest, null); assert.match(none.reason!, /Plug in the Quest/); assert.equal(none.problem, false);
  const noAdb = await link(null).status('cable');
  assert.equal(noAdb.tools, false); assert.equal(noAdb.reason, 'Install Android tools on this PC to use a headset. On the Build tab, press Setup and install Android platform-tools (adb).'); assert.equal(noAdb.problem, true);
});

test('cable status confirms a temporary inventory gap before reporting Disconnected (stable cable Run)', async () => {
  const adb = new StandInAdb(), run = adb.run;
  let missed: AdbResult | undefined;
  adb.run = async (args, options) => {
    if (args[0] === 'devices' && missed) { const result = missed; missed = undefined; return result; }
    return run(args, options);
  };
  const headset = link(adb);
  const incomplete: AdbResult[] = [
    { code: 0, stdout: 'List of devices attached\r\n\r\n', stderr: '' },
    { code: -1, stdout: '', stderr: '', transportFailure: 'timeout' },
  ];
  for (const result of incomplete) {
    missed = result;
    const found = await headset.status('cable');
    assert.equal(found.quest?.name, 'Meta Quest 3');
    assert.equal(found.reason, null);
  }
  adb.quest.cable = null;
  const unplugged = await headset.status('cable');
  assert.equal(unplugged.quest, null);
  assert.match(unplugged.reason!, /Plug in the Quest/);
  await assert.rejects(headset.connect('cable', () => {}), /Plug in the Quest/);
});

test('USB debugging refusal blocks cable Run without waiting for a retry (stable cable Run)', async () => {
  const adb = new StandInAdb();
  adb.quest.state = 'unauthorized';
  await assert.rejects(link(adb).connect('cable', () => {}), /allow USB debugging/);
  assert.deepEqual(adb.calls, [['devices', '-l']]);
});

test('Headset setup\'s adb is its platform-tools step\'s, else the one in its Android SDK, and none before either is installed', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'headset-adb' }), config = path.join(workspace, 'config', 'plugins', 'platform-headset');
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const tools = path.join(config, 'tools', 'platform-tools-37.0.4'), sdk = path.join(config, 'tools', 'android-sdk');
  for (const folder of [tools, path.join(sdk, 'platform-tools')]) { await mkdir(folder, { recursive: true }); await writeFile(path.join(folder, exe), ''); }
  const record = (value: object) => writeFile(path.join(config, 'installed.json'), JSON.stringify(value, null, 2) + '\n');
  assert.equal(await pinnedAdb(workspace), null);
  // The record shapes Headset setup's install steps write (embedded/plugins/platform-headset/packager/src/install.mjs).
  const androidSdk = { version: '22.0', path: sdk, packages: ['platform-tools', 'build-tools;36.1.0', 'platforms;android-36'] };
  await record({ androidSdk });
  assert.equal(await pinnedAdb(workspace), path.join(sdk, 'platform-tools', exe));
  await record({ androidSdk, platformTools: { version: '37.0.4', path: tools } });
  assert.equal(await pinnedAdb(workspace), path.join(tools, exe));
});

test('Wi-Fi reads wlan0 before the USB restart, then waits for adbd and uses the confirmed Wi-Fi link', async () => {
  const adb = new StandInAdb(), saved = { value: null as string | null }, headset = link(adb, saved);
  adb.usbRestartMs = 180;
  assert.equal((await headset.status('wifi')).quest?.transport, 'usb');
  assert.equal(await headset.connect('wifi', () => {}), '192.168.1.42:5555');
  assert.equal(saved.value, '192.168.1.42:5555');
  assert.deepEqual(adb.calls.filter(call => call[3] === 'ip' || call.includes('tcpip') || call.includes('wait-for-device') || call[0] === 'connect').map(call => call.join(' ')), [
    `-s ${SERIAL} shell ip -f inet addr show`, 'connect 192.168.1.42:5555', `-s ${SERIAL} tcpip 5555`, `-s ${SERIAL} wait-for-device`, 'connect 192.168.1.42:5555',
  ]);
  assert.equal((await headset.status('wifi')).quest?.transport, 'wifi', 'two transports of the same Quest are not two Wi-Fi devices');
  adb.quest.cable = null;
  assert.equal((await headset.status('wifi')).quest?.transport, 'wifi');
  // The link drops; the saved address brings it back without the cable and without another restart.
  adb.wifiLink = null;
  assert.equal(await link(adb, saved).connect('wifi', () => {}), '192.168.1.42:5555');
  assert.equal(adb.calls.filter(call => call.includes('tcpip')).length, 1);
  // The remembered Quest stops answering: Run may still start, and Play waits for it.
  adb.quest.listening = false; adb.wifiLink = null;
  assert.deepEqual(await link(adb, saved).status('wifi'), { tools: true, quest: null, reason: HEADSET_WIFI_WAITING, problem: false, waiting: true });
});

test('already listening on a saved or freshly read address reconnects first without tcpip', async () => {
  for (const value of ['192.168.1.42:5555', null]) {
    const adb = new StandInAdb(), saved = { value };
    adb.quest.listening = true;
    if (!value) adb.wifiAddressFailures = 1;
    assert.equal(await link(adb, saved).connect('wifi', () => {}), '192.168.1.42:5555');
    assert.equal(saved.value, '192.168.1.42:5555');
    assert.equal(adb.calls.filter(call => call[3] === 'ip').length, value ? 0 : 2);
    assert.ok(!adb.calls.some(call => call.includes('tcpip')));
  }
});

test('first Wi-Fi switch retries the same saved target only after adbd changes', async () => {
  const adb = new StandInAdb(), saved = { value: '192.168.1.42:5555' };
  assert.equal(await link(adb, saved).connect('wifi', () => {}), saved.value);
  assert.deepEqual(adb.calls.filter(call => call[0] === 'connect' || call.includes('tcpip')).map(call => call[0] === 'connect' ? 'connect' : 'tcpip'), ['connect', 'tcpip', 'connect']);
});

test('Wi-Fi distinguishes a successful empty wlan0 read from a failed read and switches neither', async () => {
  const adb = new StandInAdb(), headset = link(adb);
  adb.quest.wifiIp = null;
  await assert.rejects(headset.connect('wifi', () => {}), /The Quest has no Wi-Fi address/);
  assert.equal(adb.calls.filter(call => call[3] === 'ip').length, 1);
  adb.wifiAddressFailures = Infinity;
  await assert.rejects(headset.connect('wifi', () => {}), /Could not read the Quest’s Wi-Fi address over USB/);
  assert.equal(adb.calls.filter(call => call[3] === 'ip').length, 4);
  assert.ok(!adb.calls.some(call => call.includes('tcpip') || call[0] === 'connect'));
});

test('Wi-Fi on an unreachable network retries then gives the network diagnosis, not a missing address', async () => {
  const adb = new StandInAdb(); adb.wifiUnreachable = true;
  await assert.rejects(link(adb).connect('wifi', () => {}), /Could not reach the Quest;.*same network$/);
  assert.equal(adb.calls.filter(call => call.includes('tcpip')).length, 1);
  assert.equal(adb.calls.filter(call => call[0] === 'connect').length, 6);
});

// A Quest this PC reached over Wi-Fi before can sleep or drop off the network. Only that it does not answer is waited out;
// a refusal or a setting to fix is not (asked for: "without retrying authorization or configuration errors").
const WIFI = '192.168.1.42:5555';
const unreachableAt = (serial: string) => (error: unknown) => error instanceof HeadsetUnreachable && headsetUnreachable(error) && error.serial === serial;
const refused = (pattern: RegExp) => (error: unknown) => error instanceof HeadsetError && !headsetUnreachable(error) && pattern.test((error as Error).message);

test('a remembered Wi-Fi Quest that is offline or gone reads as waiting; one asking for debugging is a problem', async () => {
  const adb = new StandInAdb(), saved = { value: WIFI };
  adb.quest.cable = null; adb.quest.listening = true; adb.wifiUnreachable = true;
  const waiting = { tools: true, quest: null, reason: HEADSET_WIFI_WAITING, problem: false, waiting: true };
  assert.deepEqual(await link(adb, saved).status('wifi'), waiting, 'not answering');
  adb.wifiUnreachable = false; adb.wifiLink = WIFI; adb.wifiState = 'offline';
  assert.deepEqual(await link(adb, saved).status('wifi'), waiting, 'listed offline while it sleeps');
  adb.wifiState = 'unauthorized';
  assert.deepEqual(await link(adb, saved).status('wifi'), { tools: true, quest: null, reason: 'Put the headset on and allow USB debugging (it shows unauthorized)', problem: true });
  adb.wifiLink = null; adb.wifiUnreachable = true;
  assert.deepEqual(await link(adb, saved).status('cable'), { tools: true, quest: null, reason: 'Plug in the Quest with a USB cable and turn on Developer Mode', problem: false }, 'the cable never waits');
  assert.deepEqual(await link(adb, { value: null }).status('wifi'), { tools: true, quest: null, reason: HEADSET_WIFI_FIRST, problem: false }, 'nothing remembered');
});

test('Wi-Fi connect names the remembered address it could not reach, and a bound connect reaches only that address', async () => {
  const adb = new StandInAdb(), saved = { value: WIFI };
  adb.quest.cable = null; adb.quest.listening = true; adb.wifiUnreachable = true;
  await assert.rejects(link(adb, saved).connect('wifi', () => {}), error => unreachableAt(WIFI)(error) && /Could not reach the Quest;.*same network$/.test((error as Error).message));
  await assert.rejects(link(adb, saved).connect('wifi', () => {}, undefined, WIFI), unreachableAt(WIFI), 'connect refused');
  // adb answers "already connected" for a link it holds even while the Quest behind it is offline.
  adb.wifiUnreachable = false; adb.wifiLink = WIFI; adb.wifiState = 'offline';
  await assert.rejects(link(adb, saved).connect('wifi', () => {}), unreachableAt(WIFI), 'already connected, not ready');
  await assert.rejects(link(adb, saved).connect('wifi', () => {}, undefined, WIFI), unreachableAt(WIFI), 'bound: already connected, not ready');
  adb.wifiState = 'unauthorized';
  await assert.rejects(link(adb, saved).connect('wifi', () => {}, undefined, WIFI), refused(/Allow debugging on the Quest/));
  await assert.rejects(link(adb, saved).connect('wifi', () => {}), refused(/Allow debugging on the Quest/));
  adb.wifiState = null;
  // Another Quest ready over Wi-Fi is never taken in its place.
  const other = '192.168.1.77:5555', devices = adb.run;
  adb.run = async (args, options) => {
    const reply = await devices(args, options);
    return args[0] === 'devices' ? { ...reply, stdout: reply.stdout.replace(/\r\n\r\n$/, `\r\n${other.padEnd(22)}device product:eureka model:Quest_3 device:eureka transport_id:3\r\n\r\n`) } : reply;
  };
  assert.equal(await link(adb, saved).connect('wifi', () => {}, undefined, WIFI), WIFI, 'the bound Quest answers');
  adb.wifiLink = null; adb.wifiUnreachable = true;
  await assert.rejects(link(adb, saved).connect('wifi', () => {}, undefined, WIFI), unreachableAt(WIFI));
  assert.ok(!adb.calls.some(call => call.includes(other) && call[0] !== 'devices'), 'nothing is sent to the other Quest');
});

test('package lookups and reverse mappings tell a Quest that stopped answering from one that answered', async () => {
  const adb = new StandInAdb(), headset = link(adb);
  adb.quest.cable = null; adb.wifiLink = WIFI; adb.quest.listening = true;
  adb.wifiState = 'offline';
  await assert.rejects(headset.selectLaunch(WIFI), unreachableAt(WIFI));
  await assert.rejects(headset.reverse(WIFI, [5181]), unreachableAt(WIFI));
  await assert.rejects(headset.runtimePackage(WIFI), error => error instanceof RuntimePackageLookupError && headsetUnreachable(error));
  adb.wifiState = 'unauthorized';
  await assert.rejects(headset.selectLaunch(WIFI), refused(/Could not check for Meta Browser/));
  await assert.rejects(headset.runtimePackage(WIFI), refused(/Quest debugging is not allowed/));
  adb.wifiState = null; adb.metaInstalled = false;
  await assert.rejects(headset.selectLaunch(WIFI), refused(/Meta Browser is not available/));
  await headset.reverse(WIFI, [5181]);
  await assert.rejects(headset.reverse(WIFI, [5181]), refused(/adb reverse for port 5181 failed: cannot rebind/));
});

test('Cable mode runs on the cable Quest and refuses when only Wi-Fi is left', async () => {
  const adb = new StandInAdb();
  adb.wifiLink = '192.168.1.42:5555';
  assert.equal(await link(adb).connect('cable', () => {}), SERIAL);
  adb.quest.cable = null;
  await assert.rejects(link(adb).connect('cable', () => {}), /Plug in the Quest/);
});

test('a late crash marker must name the Meta browser and the immersive activity in the same fatal block', () => {
  const adb = new StandInAdb(), now = Date.now() / 1000;
  adb.crashAt(now + 0.1);
  assert.ok(isHeadsetLaunchCrash(adb.crashRecords, now));
  assert.ok(!isHeadsetLaunchCrash(adb.crashRecords, now + 0.2));
  assert.ok(!isHeadsetLaunchCrash(adb.crashRecords.replace('Process: com.oculus.browser,', 'Process: com.example.other,'), now));
  assert.ok(!isHeadsetLaunchCrash(adb.crashRecords.replaceAll('WebXRCustomTabActivity', 'OtherActivity'), now));
  assert.ok(!isHeadsetLaunchCrash(adb.crashRecords.replace('FATAL EXCEPTION: main', 'Sleep mode'), now));
});

test('Android refusal of the Meta VIEW redacts the receipt and never launches a fallback', async () => {
  const adb = new StandInAdb(), headset = link(adb), page = new URL('http://127.0.0.1:5181/preview/app/?app-immersive-run=private');
  const lane = await headset.selectLaunch(SERIAL);
  assert.equal(lane.id, 'meta-browser'); assert.equal(lane.entry, 'manual');
  assert.deepEqual(adb.calls[0], ['-s', SERIAL, 'shell', 'pm', 'path', 'com.oculus.browser']);
  adb.rejectLaunch = true;
  await assert.rejects(headset.open(SERIAL, page, lane), error => error instanceof Error && /Android did not open Meta Browser/.test(error.message) && !error.message.includes('private'));
  assert.deepEqual(adb.calls[1], ['-s', SERIAL, 'shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-p', 'com.oculus.browser', '-d', `'${page.href}'`]);
  await assert.rejects(headset.open(SERIAL, new URL('http://192.168.1.42:5181/'), lane), /only a local/);
  assert.equal(adb.calls.length, 2);
  assert.equal(adb.activity, null);
});

test('Meta DevTools closes only the exact owned page and removes just its forward', async t => {
  const adb = new StandInAdb(), headset = link(adb), lane = await headset.selectLaunch(SERIAL), devtools = await standInDevTools(adb);
  t.after(() => devtools.close());
  const page = new URL('http://127.0.0.1:5181/preview/app/?app-immersive-run=only-our-receipt');
  const own = { id: 'target-A', url: page.href, type: 'page' };
  const other = { id: 'target-B', url: `${page.href}-different`, title: 'Unrelated tab', type: 'page' };
  const close = (ms = 2_500) => headset.closeOwnedPage(SERIAL, page, lane, Date.now() + ms);
  devtools.targets = [other, own];
  adb.forwarded.add(49999);
  assert.equal(await close(), 'closed');
  assert.deepEqual(devtools.targets, [other]);
  assert.deepEqual(devtools.closed, [own.id]);
  assert.deepEqual([...adb.forwarded], [49999]);
  assert.deepEqual(adb.calls.filter(call => call[2] === 'forward'), [
    ['-s', SERIAL, 'forward', '--no-rebind', 'tcp:0', 'localabstract:chrome_devtools_remote'],
    ['-s', SERIAL, 'forward', '--remove', `tcp:${adb.devtoolsPort}`],
  ]);
  assert.equal(await close(), 'absent');
  devtools.targets = [own, { ...own, id: 'copied-tab' }];
  assert.equal(await close(), 'ambiguous');
  devtools.targets = [own];
  const secondRead = devtools.lists + 2;
  devtools.onList = () => { if (devtools.lists === secondRead) devtools.targets = [{ ...own, url: other.url }]; };
  assert.equal(await close(), 'absent', 'a re-navigated target is not closed');
  devtools.onList = undefined;
  devtools.targets = [own];
  assert.equal(await close(), 'closed', 'only page is still closed by its target, never by stopping the browser');
  assert.deepEqual(devtools.targets, []);
  assert.deepEqual(devtools.closed, [own.id, own.id]);
  assert.ok(!adb.calls.some(call => call.includes('force-stop')));
});

test('Play closes exact built-in new tabs only, after revalidating the Run and each target', async t => {
  const adb = new StandInAdb(), headset = link(adb), lane = await headset.selectLaunch(SERIAL), devtools = await standInDevTools(adb);
  t.after(() => devtools.close());
  const page = new URL('http://127.0.0.1:5181/preview/app/?app-immersive-run=active');
  const target = (id: string, url: string, type = 'page') => ({ id, url, type });
  const own = target('owned', page.href);
  const changed = target('changed', 'chrome://newtab/');
  const real = target('other-page', 'https://other.invalid/newtab');
  const blank = target('unknown-blank', 'about:blank');
  const decorated = target('noncanonical', 'chrome-native://newtab/?query=anything');
  const worker = target('worker', 'chrome://newtab/', 'service_worker');
  const empty = target('empty', 'chrome://newtab'), native = target('native', 'chrome-native://newtab/');
  devtools.targets = [own, changed, real, blank, decorated, worker, empty, native];
  devtools.onList = () => { if (devtools.lists === 2) changed.url = 'https://navigated.invalid/'; };
  await headset.closeEmptyCompanions(SERIAL, page, lane, Date.now() + 1_800);
  assert.deepEqual(devtools.closed, ['empty', 'native']);
  assert.deepEqual(devtools.targets, [own, changed, real, blank, decorated, worker]);
  assert.equal(adb.forwarded.size, 0);

  devtools.targets = [own, empty];
  const secondRead = devtools.lists + 2;
  devtools.onList = () => { if (devtools.lists === secondRead) own.url = 'https://now-another-page.invalid/'; };
  await headset.closeEmptyCompanions(SERIAL, page, lane, Date.now() + 1_800);
  assert.deepEqual(devtools.closed, ['empty', 'native'], 'if the Run navigates away before close, the remaining empty tab stays');
  assert.equal(adb.forwarded.size, 0);
});

test('Play tidying aborts on Stop without a close or a leftover forward', async t => {
  const adb = new StandInAdb(), headset = link(adb), lane = await headset.selectLaunch(SERIAL), devtools = await standInDevTools(adb);
  t.after(() => devtools.close());
  const page = new URL('http://127.0.0.1:5181/preview/app/?app-immersive-run=active');
  devtools.targets = [{ id: 'run', url: page.href, type: 'page' }, { id: 'empty', url: 'chrome://newtab/', type: 'page' }];
  const abort = new AbortController();
  devtools.onList = () => { if (devtools.lists === 2) { devtools.stallList = true; abort.abort(); } };
  await headset.closeEmptyCompanions(SERIAL, page, lane, Date.now() + 1_800, abort.signal);
  assert.equal(devtools.lists, 2);
  assert.deepEqual(devtools.closed, []);
  assert.equal(adb.forwarded.size, 0);
});

test('Stop also closes the built-in new tab that appears after our sole page goes away', async t => {
  const adb = new StandInAdb(), headset = link(adb), lane = await headset.selectLaunch(SERIAL), devtools = await standInDevTools(adb);
  t.after(() => devtools.close());
  const page = new URL('http://127.0.0.1:5181/preview/app/?app-immersive-run=stopping');
  devtools.targets = [{ id: 'sole', url: page.href, type: 'page' }];
  devtools.onClosed = id => {
    if (id === 'sole') setTimeout(() => devtools.targets.push({ id: 'empty-window', url: 'chrome-native://newtab/', type: 'page' }), 225);
  };
  assert.equal(await headset.closeOwnedPage(SERIAL, page, lane, Date.now() + 2_500), 'closed');
  assert.deepEqual(devtools.closed, ['sole', 'empty-window']);
  assert.deepEqual(devtools.targets, []);
  assert.ok(!adb.calls.some(call => call.includes('force-stop')));
});

test('missing, slow and disconnected DevTools replies fail closed within the cleanup budget', async t => {
  const adb = new StandInAdb(), headset = link(adb), lane = await headset.selectLaunch(SERIAL);
  const page = new URL('http://127.0.0.1:5181/preview/app/?app-immersive-run=retired');
  const close = () => headset.closeOwnedPage(SERIAL, page, lane, Date.now() + 550);
  assert.equal(await close(), 'unavailable');
  const devtools = await standInDevTools(adb); t.after(() => devtools.close());
  devtools.stallList = true;
  const started = Date.now();
  assert.equal(await close(), 'unavailable');
  assert.ok(Date.now() - started < 900);
  assert.equal(adb.forwarded.size, 0);
  adb.quest.cable = null;
  assert.equal(await close(), 'unavailable');
  assert.deepEqual(devtools.closed, []);
});

test('the approved owned-route cleanup leaves an existing reverse on the Quest intact', async () => {
  const adb = new StandInAdb(), headset = link(adb);
  await headset.reverse(SERIAL, [5300]);
  await assert.rejects(headset.reverse(SERIAL, [5181, 5300]), /cannot rebind/);
  assert.deepEqual([...adb.reversed], [5300]);
  await headset.reverse(SERIAL, [5181]);
  adb.remapped.set(5181, 5182);
  await headset.unreverse(SERIAL, [5181]);
  assert.deepEqual([...adb.reversed], [5300, 5181], 'cleanup does not remove a changed tuple');
});

// Intent (captain): headset photos are taken at 2160x2160, sent on the capture request itself, never as a headset setting.
test('a headset photo asks the capture service for 2160x2160, or another size when one is given, and changes no property', async () => {
  const calls: string[][] = [];
  const run = async (args: string[]): Promise<AdbResult> => {
    calls.push(args);
    const taken = calls.filter(call => call.includes('startservice')).length;
    const shell = args.slice(3);
    if (shell[0] === 'ls') return { code: 0, stdout: Array.from({ length: taken }, (_, i) => `shot${i}.jpg\n`).join(''), stderr: '' };
    return { code: 0, stdout: shell[0] === 'stat' ? '1000\n' : '', stderr: '' };
  };
  const quest = new HeadsetLink({ run, wifi: { read: async () => null, write: async () => {} } });
  await quest.captureScreenshot(SERIAL, 'a.jpg', { pollMs: 1 });
  await quest.captureScreenshot(SERIAL, 'b.jpg', { pollMs: 1, size: 2880 });
  const started = calls.filter(call => call.includes('startservice')).map(call => call.slice(call.indexOf('TAKE_SCREENSHOT')).join(' '));
  assert.deepEqual(started, ['TAKE_SCREENSHOT --ei screenshot_width 2160 --ei screenshot_height 2160', 'TAKE_SCREENSHOT --ei screenshot_width 2880 --ei screenshot_height 2880']);
  assert.ok(!calls.some(call => call.includes('setprop')));
});
