// A stand-in for the pinned adb that answers like a Meta Quest 3: the subset of adb the headset run uses, with the same
// output formats, the Quest's own state (Wi-Fi address, reverse ports, immersive activity) and every call recorded.
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HEADSET_RUNTIME_ID } from '../../src/headset-runtime-gateway.ts';
import type { AdbResult, AdbRun } from '../../src/headset-adb.ts';

export interface StandInQuest {
  /** USB serial; null while no cable is plugged in. */
  cable: string | null;
  /** `device`, `unauthorized` or `offline` as adb lists the links. */
  state: string;
  model: string;
  wifiIp: string | null;
  /** Whether `adb tcpip` was run, so the Quest listens on its Wi-Fi port. */
  listening: boolean;
}

export class StandInAdb {
  quest: StandInQuest = { cable: '2G0YC1ZF8K03EY', state: 'device', model: 'Quest_3', wifiIp: '192.168.1.42', listening: false };
  /** The Wi-Fi link adb holds: its serial, or null. */
  wifiLink: string | null = null;
  /** How adb lists the Wi-Fi link when it differs from the Quest's own state, such as `offline` while the Quest sleeps. */
  wifiState: string | null = null;
  readonly reversed = new Set<number>();
  readonly remapped = new Map<number, number>();
  readonly forwarded = new Set<number>();
  devtoolsPort: number | null = null;
  activity: URL | null = null;
  rejectLaunch = false;
  metaInstalled = true;
  runtimeInstalled = false;
  runtimeVersionCode = 1;
  runtimeSigner = 'local';
  runtimeDigestSupported = true;
  rejectRuntimeLaunch = false;
  runtimeCrashes = 0;
  crashDialogOpen = false;
  runtimeViewsWhileDialogOpen = 0;
  crashRecords = '';
  crashAt(epoch = Date.now() / 1000): void {
    this.crashDialogOpen = true;
    this.crashRecords += ['FATAL EXCEPTION: main', 'Process: com.oculus.browser, PID: 5252',
      'java.lang.RuntimeException: Unable to destroy activity {com.oculus.browser/com.oculus.browser.WebXRCustomTabActivity}: fixture failure',
    ].map(line => `${epoch.toFixed(3)}  5252  5252 E AndroidRuntime: ${line}\r\n`).join('');
  }
  /** What `dumpsys power` shows until the headset is told it is worn; `unreadable` makes the call fail. */
  power: 'awake' | 'asleep' | 'standby' | 'unreadable' = 'awake';
  /** Readings that follow `prox_close`, one per read; the last one stays. Empty: the headset wakes at once. */
  wakeReadings: Array<'awake' | 'asleep' | 'standby' | 'unreadable'> = [];
  refuseProximity = false;
  /** What the Quest's own `ro.serialno` says, the same over cable and Wi-Fi. */
  hardwareSerial = 'QUESTSERIAL0001';
  /** Proximity broadcast actions, in the order the headset received them. */
  readonly proximity: string[] = [];
  private woken = false;
  launchGate?: Promise<void>;
  holder?: ChildProcess;
  readonly holdSerials: string[] = [];
  usbRestartMs = 0;
  /** The adb server has lost the plugged-in Quest: it lists no USB row until the server restarts. */
  serverLostUsb = false;
  /** The Quest dropped off USB with its cable in: it comes back when its adb restarts in USB mode (`adb usb`). */
  usbDropped = false;
  wifiAddressFailures = 0;
  wifiUnreachable = false;
  private restartingUntil = 0;
  onLaunch?: (url: URL) => void;
  readonly calls: string[][] = [];

  run: AdbRun = async (args, options) => {
    this.calls.push(args);
    const restart = this.restartingUntil - Date.now();
    if (args[2] === 'wait-for-device' && args[1] === this.quest.cable && restart > 0) {
      await new Promise(resolve => setTimeout(resolve, Math.min(restart + 5, options?.timeoutMs ?? 15_000)));
    }
    const answer = this.answer(args);
    if (args.includes('android.intent.action.VIEW')) await this.launchGate;
    return answer;
  };
  hold = (serial: string): ChildProcess => {
    this.holdSerials.push(serial);
    return this.holder = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e6)'], { stdio: 'ignore', windowsHide: true });
  };

  // adb lists product, model and device only for a device that allows USB debugging: it learns them from the device's
  // own reply, which an unauthorized or offline device does not send.
  private line(serial: string, usb: boolean) {
    const state = this.stateOf(usb), identity = state === 'device' ? `product:eureka model:${this.quest.model} device:eureka ` : '';
    return `${serial.padEnd(22)}${state} ${usb ? 'usb:1-1 ' : ''}${identity}transport_id:${usb ? 1 : 2}`;
  }
  private stateOf(usb: boolean) { return usb ? this.quest.state : this.wifiState ?? this.quest.state; }
  private get runtimePath() { return `/data/app/~~sample==/${HEADSET_RUNTIME_ID}-${this.runtimeSigner}==/base.apk`; }

  private answer(args: string[]): AdbResult {
    const ok = (stdout = ''): AdbResult => ({ code: 0, stdout, stderr: '' }), fail = (stdout: string): AdbResult => ({ code: 1, stdout, stderr: '' });
    const rest = [...args], serial = rest[0] === '-s' ? (rest.shift(), rest.shift()) : undefined;
    const [verb, ...tail] = rest;
    const usb = Date.now() >= this.restartingUntil && !this.serverLostUsb && !this.usbDropped ? this.quest.cable : null;
    if (serial && serial !== usb && serial !== this.wifiLink) return fail(`error: device '${serial}' not found`);
    // adb refuses a command for a device that is listed but not ready, as it does for a sleeping Quest's dropped Wi-Fi link.
    const listed = serial && this.stateOf(serial === usb);
    if (listed && listed !== 'device') return fail(listed === 'unauthorized' ? 'error: device unauthorized.' : `error: device ${listed}`);
    // The host server: a restart drops every transport, the Wi-Fi link included, and looks for USB devices again.
    if (verb === 'kill-server') { this.serverLostUsb = false; this.wifiLink = null; return ok(); }
    if (verb === 'start-server') return ok();
    if (verb === 'server-status') return ok('usb_backend: NATIVE\r\nversion: "37.0.4-14542204"\r\nexecutable_absolute_path: "C:\\\\tools\\\\adb.exe"\r\n');
    if (verb === 'usb' && serial && serial === this.wifiLink) { this.quest.listening = false; this.wifiLink = null; this.usbDropped = false; return ok('restarting in USB mode\r\n'); }
    if (verb === 'devices') {
      const lines = ['List of devices attached'];
      if (usb) lines.push(this.line(usb, true));
      if (this.wifiLink) lines.push(this.line(this.wifiLink, false));
      return ok(lines.join('\r\n') + '\r\n\r\n');
    }
    if (verb === 'wait-for-device') return ok();
    if (verb === 'tcpip') {
      this.restartingUntil = Date.now() + this.usbRestartMs;
      this.quest.listening = true;
      return ok(`restarting in TCP mode port: ${tail[0]}\r\n`);
    }
    if (verb === 'connect') {
      if (this.quest.listening && !this.wifiUnreachable && Date.now() >= this.restartingUntil && tail[0] === `${this.quest.wifiIp}:5555`) {
        const already = this.wifiLink === tail[0]; this.wifiLink = tail[0];
        return ok(`${already ? 'already ' : ''}connected to ${tail[0]}\r\n`);
      }
      return fail(`cannot connect to ${tail[0]}: No connection could be made because the target machine actively refused it. (10061)\r\n`);
    }
    if (verb === 'forward') {
      if (tail[0] === '--remove') { this.forwarded.delete(Number(tail[1]?.split(':')[1])); return ok(); }
      if (tail.join(' ') !== '--no-rebind tcp:0 localabstract:chrome_devtools_remote' || !this.devtoolsPort) return fail('devtools socket unavailable');
      this.forwarded.add(this.devtoolsPort);
      return ok(`${this.devtoolsPort}\r\n`);
    }
    if (verb === 'logcat' && tail.includes('crash')) return ok(this.crashRecords);
    if (verb === 'pull' && this.runtimeInstalled && tail[0] === this.runtimePath && tail[1]) { writeFileSync(tail[1], this.runtimeSigner); return ok('pulled'); }
    if (verb === 'install' && tail.length === 1) {
      if (this.runtimeInstalled) return fail('INSTALL_FAILED_ALREADY_EXISTS');
      this.runtimeInstalled = true; return ok('Success\r\n');
    }
    if (verb === 'reverse') {
      if (tail[0] === '--list') return ok([...this.reversed].map(port => `UsbFfs tcp:${port} tcp:${this.remapped.get(port) ?? port}\r\n`).join(''));
      const port = Number(/tcp:(\d+)/.exec(tail.join(' '))?.[1]);
      if (tail[0] === '--remove') { this.reversed.delete(port); this.remapped.delete(port); }
      else if (tail[0] === '--no-rebind' && this.reversed.has(port)) return fail('adb: error: cannot rebind existing socket');
      else {
        this.reversed.add(port);
        const pc = Number(tail.at(-1)?.split(':')[1]);
        if (pc && pc !== port) this.remapped.set(port, pc);
      }
      return ok(tail[0] === '--remove' ? '' : `${port}\r\n`);
    }
    if (verb === 'shell') {
      const [program, ...flags] = tail;
      if (program === 'pm' && flags[0] === 'path' && flags[1] === 'com.oculus.browser') return this.metaInstalled ? ok('package:/system/app/Browser/Browser.apk\r\n') : fail('');
      if (program === 'pm' && flags[0] === 'path' && flags[1] === HEADSET_RUNTIME_ID) return this.runtimeInstalled ? ok('package:' + this.runtimePath + '\r\n') : fail('');
      if (program === 'dumpsys' && flags[0] === 'package' && flags[1] === HEADSET_RUNTIME_ID) return this.runtimeInstalled ? ok(`Packages:\r\n  Package [${HEADSET_RUNTIME_ID}]\r\n    versionCode=${this.runtimeVersionCode} minSdk=24\r\n`) : fail('');
      if (program === 'toybox' && flags[0] === 'sha256sum') {
        if (!this.runtimeDigestSupported || !this.runtimeInstalled || flags[1] !== `'${this.runtimePath}'`) return fail('digest unavailable');
        return ok(`${createHash('sha256').update(this.runtimeSigner).digest('hex')}  ${this.runtimePath}\r\n`);
      }
      if (program === 'am' && flags[0] === 'force-stop' && flags[1] === HEADSET_RUNTIME_ID) {
        if (this.activity?.hostname === 'localhost') this.activity = null;
        return ok();
      }
      if (program === 'getprop' && flags[0] === 'ro.serialno') return ok(`${this.hardwareSerial}\r\n`);
      if (program === 'dumpsys' && flags[0] === 'power') {
        if (this.woken && this.wakeReadings.length) this.power = this.wakeReadings.length > 1 ? this.wakeReadings.shift()! : this.wakeReadings[0];
        if (this.power === 'unreadable') return fail('Can\'t find service: power');
        const words = { awake: 'mWakefulness=Awake\r\n', asleep: 'mWakefulness=Asleep\r\n', standby: 'mWakefulness=Awake\r\n  VrPowerState: STANDBY\r\n' };
        return ok(`POWER MANAGER (dumpsys power)\r\n${words[this.power]}`);
      }
      if (program === 'am' && flags[0] === 'broadcast' && flags[1] === '-a') {
        if (this.refuseProximity) return fail('Error: Broadcast not permitted');
        this.proximity.push(flags[2]);
        if (flags[2].endsWith('.prox_close')) {
          this.woken = true;
          if (!this.wakeReadings.length) this.power = 'awake';
        } else this.woken = false;
        return ok('Broadcasting: Intent { act=' + flags[2] + ' }\r\nBroadcast completed: result=0\r\n');
      }
      if (program === 'date' && flags[0] === '+%s.%N') return ok(`${(Date.now() / 1000).toFixed(3)}\r\n`);
      if (program === 'ip') {
        if (this.wifiAddressFailures > 0) { this.wifiAddressFailures--; return { code: 1, stdout: '', stderr: 'error: device offline' }; }
        const loopback = '1: lo: <LOOPBACK,UP> mtu 65536\r\n    inet 127.0.0.1/8 scope host lo\r\n';
        return ok(loopback + (this.quest.wifiIp ? `4: wlan0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500\r\n    inet ${this.quest.wifiIp}/24 brd 192.168.1.255 scope global wlan0\r\n` : ''));
      }
      if (program === 'am' && flags[0] === 'start') {
        const runtime = flags.slice(1, 7).join(' ') === `-W -a android.intent.action.VIEW -n ${HEADSET_RUNTIME_ID}/${HEADSET_RUNTIME_ID}.LauncherActivity -d`;
        if ((!runtime && flags.slice(1, 7).join(' ') !== '-W -a android.intent.action.VIEW -p com.oculus.browser -d') || flags.length !== 8) return fail('Error: unexpected launch options');
        const address = (flags[flags.indexOf('-d') + 1] ?? '').replace(/^'|'$/g, '');
        if (runtime && this.rejectRuntimeLaunch || this.rejectLaunch) return ok(`Starting: Intent { dat=${address} }\r\nStatus: timeout\r\n`);
        this.activity = new URL(address);
        if (runtime && this.crashDialogOpen) this.runtimeViewsWhileDialogOpen++;
        this.onLaunch?.(this.activity);
        if (runtime && this.runtimeCrashes > 0) {
          this.runtimeCrashes--;
          this.crashAt(Date.now() / 1000 + 0.02);
          this.activity = null;
        }
        return ok(`Starting: Intent { dat=${address} }\r\nStatus: ok\r\nLaunchState: COLD\r\nWaitTime: 827\r\nComplete\r\n`);
      }
    }
    return fail(`adb: unknown command ${rest.join(' ')}`);
  }
}

/** A local in-memory DevTools inventory. No real device, browser profile or ADB executable is used. */
export async function standInDevTools(adb: StandInAdb) {
  const state = { targets: [] as Array<{ id: string; url: string; title?: string; type: string }>, closed: [] as string[],
    lists: 0, stallList: false, closeGate: undefined as Promise<void> | undefined, onList: undefined as (() => void) | undefined,
    onClosed: undefined as ((id: string) => void) | undefined };
  const server = http.createServer((req, res) => {
    if (!adb.devtoolsPort || !adb.forwarded.has(adb.devtoolsPort)) { res.writeHead(503).end(); return; }
    if (req.url === '/json/list') {
      state.lists++;
      if (state.stallList) return;
      state.onList?.();
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(state.targets)); return;
    }
    const id = /^\/json\/close\/([^/?]+)$/.exec(req.url ?? '')?.[1];
    if (!id) { res.writeHead(404).end(); return; }
    state.closed.push(id);
    void Promise.resolve(state.closeGate).then(() => {
      const index = state.targets.findIndex(target => target.id === id);
      if (index >= 0) { state.targets.splice(index, 1); state.onClosed?.(id); }
      res.writeHead(index >= 0 ? 200 : 404).end();
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  adb.devtoolsPort = (server.address() as { port: number }).port;
  return Object.assign(state, { close: () => { server.closeAllConnections(); return new Promise<void>(resolve => server.close(() => resolve())); } });
}
