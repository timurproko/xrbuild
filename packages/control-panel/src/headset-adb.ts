// Runs an app on a Meta Quest through adb: finds the one authorized Quest on a USB cable or ADB over Wi-Fi, carries the
// panel's ports to it with `adb reverse`, and opens the immersive development runtime. The adb is one Headset setup
// installed (its platform-tools step, else its Android SDK's platform-tools); no adb found on PATH or installed with another
// tool is ever used.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { PluginServicesAvailability } from './plugin-services-availability.ts';
import { HEADSET_ANDROID_TOOLS_SETUP as NO_TOOLS, HEADSET_CABLE_FIRST as PLUG_IN, HEADSET_WIFI_FIRST as WIFI_FIRST,
  HEADSET_MULTIPLE, HEADSET_RUNTIME_INSTALL, headsetDebugging, headsetRuntimeMismatch } from '../ui/shared/headset-notices.ts';

export type HeadsetConnection = 'cable' | 'wifi';
export const isHeadsetConnection = (value: unknown): value is HeadsetConnection => value === 'cable' || value === 'wifi';
/** adb's TCP port on the Quest once `adb tcpip` switched it on. */
export const WIFI_PORT = 5555;

export interface AdbResult { code: number; stdout: string; stderr: string }
/** One adb call. Tests replace it with a stand-in that answers like a Quest. */
export type AdbRun = (args: string[], options?: { timeoutMs?: number }) => Promise<AdbResult>;

export interface AdbDevice { serial: string; state: string; model: string; product: string; transport: 'usb' | 'wifi' }
export interface Quest { serial: string; name: string; transport: 'usb' | 'wifi' }
/**
 * What the Run tab shows: the Quest (or none) and, when Run cannot start, why. `problem` marks a reason to fix before any
 * Quest can be found or used (no adb, adb failing, USB debugging not allowed, several Quests), which the Run tab shows in
 * the open; a Quest that is simply not plugged in is not one.
 */
export interface HeadsetStatus extends PluginServicesAvailability {
  tools: boolean; quest: { name: string; transport: 'usb' | 'wifi' } | null; reason: string | null; problem: boolean; setup?: HeadsetToolsSetup;
  /** Opaque identity for preserving a runtime row only for the same headset and connection. */
  deviceId?: string;
  /** Installed runtime awaiting the first observed immersive frame. Informational; not a Run blocker. */
  termsPendingFor?: string;
}
export interface HeadsetToolsSetup { label: string; detail?: string; termsUrl?: string; deviceRuntime?: string }

export interface HeadsetLaunch {
  readonly id: string;
  readonly label: string;
  readonly packageId: string;
  readonly entry: 'manual';
}

const META_BROWSER: HeadsetLaunch = Object.freeze({ id: 'meta-browser', label: 'Meta Browser', packageId: 'com.oculus.browser', entry: 'manual' });
const HEADSET_LAUNCHES = [META_BROWSER] as const;

export interface HeadsetRuntime {
  label: string;
  detail: string;
  version: string;
  packageId: string;
  activity: string;
  launchOptions: Readonly<Record<string, string | boolean>>;
  withInstaller(options: { log(line: string): void; signal?: AbortSignal; install(apk: string): Promise<void> }): Promise<void>;
}

const WIFI_SERIAL = /^\d{1,3}(?:\.\d{1,3}){3}:\d+$/;
// Codenames of the Quest line, for a headset whose model field is not in the usual `Quest_3` form.
const QUEST_PRODUCTS = new Set(['monterey', 'hollywood', 'seacliff', 'eureka', 'panther']);

/** `adb devices -l`: one device per line after the header, `serial state key:value ...`. */
export function parseDevices(output: string): AdbDevice[] {
  const devices: AdbDevice[] = [];
  for (const line of output.split(/\r?\n/)) {
    const match = /^(\S+)\s+(device|unauthorized|offline|no permissions\S*|connecting|authorizing)\b(.*)$/.exec(line.trim());
    if (!match) continue;
    const fields = Object.fromEntries([...match[3].matchAll(/(\w+):(\S+)/g)].map(field => [field[1], field[2]]));
    devices.push({ serial: match[1], state: match[2], model: fields.model ?? '', product: fields.product ?? fields.device ?? '', transport: WIFI_SERIAL.test(match[1]) ? 'wifi' : 'usb' });
  }
  return devices;
}
const isQuest = (device: AdbDevice) => /^Quest/i.test(device.model) || QUEST_PRODUCTS.has(device.product);
const deviceReceipt = (serial: string) => createHash('sha256').update(serial).digest('hex');
/** `Quest_3` is shown as `Meta Quest 3`. */
export const questName = (device: AdbDevice) => `Meta ${(/^Quest/i.test(device.model) ? device.model : 'Quest').replaceAll('_', ' ')}`;

/**
 * The adb Headset setup installed, as it recorded it in the plugin's config: its platform-tools step's, else the one in
 * the platform-tools of its Android SDK step (installed for Build); null until either is installed.
 */
export async function pinnedAdb(workspace: string): Promise<string | null> {
  let record: { platformTools?: { path?: unknown }; androidSdk?: { path?: unknown } } | null;
  try { record = JSON.parse(await fs.readFile(path.join(workspace, 'config', 'plugins', 'platform-headset', 'installed.json'), 'utf8')); } catch { return null; }
  const sdk = record?.androidSdk?.path;
  for (const folder of [record?.platformTools?.path, typeof sdk === 'string' ? path.join(sdk, 'platform-tools') : null]) {
    if (typeof folder !== 'string' || !path.isAbsolute(folder)) continue;
    const exe = path.join(folder, process.platform === 'win32' ? 'adb.exe' : 'adb');
    if (await fs.stat(exe).then(stat => stat.isFile(), () => false)) return exe;
  }
  return null;
}

export function execAdb(exe: string): AdbRun {
  return (args, { timeoutMs = 15_000 } = {}) => new Promise(resolve => {
    execFile(exe, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 4 << 20, encoding: 'utf8' }, (error, stdout, stderr) => {
      const code = error ? (typeof (error as { code?: unknown }).code === 'number' ? (error as unknown as { code: number }).code : 1) : 0;
      resolve({ code, stdout: String(stdout), stderr: error && !stderr ? error.message : String(stderr) });
    });
  });
}

const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
/** What failed, in the words adb used. */
const said = (result: AdbResult) => (result.stderr || result.stdout).trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' ') || `adb exited with ${result.code}`;
export class HeadsetError extends Error {}

export interface HeadsetLinkOptions {
  /** The adb Headset setup installed, or null while it has installed none. */
  run: AdbRun | null;
  /** The Wi-Fi address of the Quest from its last Wi-Fi setup, kept on this PC. */
  wifi: { read(): Promise<string | null>; write(address: string): Promise<void> };
  /** A long-lived process that ends when the Quest goes away; it is the run the panel's Stop ends. */
  hold?: (serial: string) => ChildProcess;
}

export class HeadsetLink {
  private readonly o: HeadsetLinkOptions;
  constructor(options: HeadsetLinkOptions) { this.o = options; }
  private get run(): AdbRun { if (!this.o.run) throw new HeadsetError(NO_TOOLS); return this.o.run; }

  private async devices(): Promise<AdbDevice[]> {
    const result = await this.run(['devices', '-l']);
    if (result.code !== 0) throw new HeadsetError(`adb could not list devices: ${said(result)}`);
    // adb learns a device's model only once the device allows USB debugging, so a Quest still asking lists none.
    return parseDevices(result.stdout).filter(device => isQuest(device) || device.state !== 'device');
  }
  /** Reconnects the saved Wi-Fi address; a Quest that is off or on another network is simply not listed afterwards. */
  private async reconnect(): Promise<void> {
    const address = await this.o.wifi.read();
    if (address) await this.run(['connect', address], { timeoutMs: 6_000 });
  }

  /** The one Quest the chosen connection can use, with the reason it cannot be used when there is none. */
  async status(connection: HeadsetConnection, runtime?: HeadsetRuntime, unchecked?: PluginServicesAvailability & { reason: string }, sawFrame?: (installation: string) => Promise<boolean>, checkBrowser = false): Promise<HeadsetStatus> {
    if (!this.o.run) return { tools: false, quest: null, reason: NO_TOOLS, problem: true };
    let quests: AdbDevice[];
    try {
      quests = await this.devices();
      if (connection === 'wifi' && !quests.some(device => device.transport === 'wifi' && device.state === 'device') && await this.o.wifi.read()) {
        await this.reconnect();
        quests = await this.devices();
      }
    } catch (error) { return { tools: true, quest: null, reason: (error as Error).message, problem: true }; }
    const usable = quests.filter(device => device.state === 'device');
    const wanted = connection === 'wifi' ? usable.filter(device => device.transport === 'wifi') : usable.filter(device => device.transport === 'usb');
    // Wi-Fi is switched on through the cable once, so a Quest on the cable is already good enough to run.
    const candidates = wanted.length || connection === 'cable' ? wanted : usable.filter(device => device.transport === 'usb');
    if (candidates.length > 1) return { tools: true, quest: null, reason: HEADSET_MULTIPLE, problem: true };
    if (candidates.length === 1) {
      const device = candidates[0], quest = { name: questName(device), transport: device.transport };
      if (checkBrowser) {
        try { await this.selectLaunch(device.serial); }
        catch (error) { return { tools: true, quest, reason: (error as Error).message, problem: true }; }
      }
      if (!runtime && !unchecked) return { tools: true, quest, reason: null, problem: false };
      const deviceId = deviceReceipt(device.serial), found = { tools: true, quest, deviceId };
      if (unchecked) return { ...found, ...unchecked, problem: true };
      if (!runtime) return { ...found, reason: null, problem: false };
      try {
        const installed = await this.runtimeInstallation(device.serial, runtime, !!sawFrame);
        if (!installed) return { ...found, reason: HEADSET_RUNTIME_INSTALL, problem: true,
          setup: { label: runtime.label, detail: runtime.detail, deviceRuntime: deviceId } };
        if (installed.version !== runtime.version) return { ...found, reason: headsetRuntimeMismatch(installed.version, runtime.version), problem: true };
        const pending = installed.key && sawFrame && !await sawFrame(installed.key);
        return { ...found, reason: null, problem: false, ...(pending ? { termsPendingFor: runtime.packageId } : {}) };
      } catch (error) { return { ...found, reason: (error as Error).message, problem: true }; }
    }
    const blocked = quests.find(device => device.state !== 'device');
    if (blocked) return { tools: true, quest: null, reason: headsetDebugging(blocked.state), problem: true };
    return { tools: true, quest: null, reason: connection === 'wifi' ? WIFI_FIRST : PLUG_IN, problem: false };
  }

  /**
   * The serial to run on. On Wi-Fi without a link yet, the Quest on the cable is switched to adb over Wi-Fi: `adb tcpip`,
   * its address read from the headset, `adb connect`, and the address kept for the next Run.
   */
  async connect(connection: HeadsetConnection, log: (line: string) => void): Promise<string> {
    const quests = await this.devices(), ready = quests.filter(device => device.state === 'device');
    if (connection === 'cable') {
      const usb = ready.filter(device => device.transport === 'usb');
      if (usb.length > 1) throw new HeadsetError('More than one Quest is connected by cable; unplug the ones you do not want to run on');
      if (!usb.length) throw new HeadsetError(quests.find(device => device.transport === 'usb' && device.state !== 'device') ? 'Put the headset on and allow USB debugging' : PLUG_IN);
      log(`Running on ${questName(usb[0])} over the cable`);
      return usb[0].serial;
    }
    let wifi = ready.filter(device => device.transport === 'wifi');
    if (!wifi.length) { await this.reconnect(); wifi = (await this.devices()).filter(device => device.transport === 'wifi' && device.state === 'device'); }
    if (wifi.length > 1) throw new HeadsetError('More than one Quest is connected over Wi-Fi; disconnect the ones you do not want to run on');
    if (wifi.length) { log(`Running on ${questName(wifi[0])} over Wi-Fi (${wifi[0].serial})`); return wifi[0].serial; }
    const usb = ready.filter(device => device.transport === 'usb');
    if (usb.length !== 1) throw new HeadsetError(WIFI_FIRST);
    const serial = usb[0].serial;
    log('Turning on ADB over Wi-Fi through the cable');
    const tcpip = await this.run(['-s', serial, 'tcpip', String(WIFI_PORT)]);
    if (tcpip.code !== 0) throw new HeadsetError(`The Quest did not switch to ADB over Wi-Fi: ${said(tcpip)}`);
    const address = await this.wifiAddress(serial);
    if (!address) throw new HeadsetError('The Quest has no Wi-Fi address; join it to the same network as this PC');
    const target = `${address}:${WIFI_PORT}`;
    let joined = false;
    // adbd restarts after `tcpip`, so the first connect can arrive before it listens.
    for (let attempt = 0; attempt < 5 && !joined; attempt++) {
      if (attempt) await sleep(1_000);
      const connected = await this.run(['connect', target], { timeoutMs: 8_000 });
      joined = connected.code === 0 && /connected to/i.test(connected.stdout) && !/cannot|failed|unable/i.test(connected.stdout);
    }
    if (!joined) throw new HeadsetError(`Could not reach the Quest at ${target}; the PC and the Quest must be on the same Wi-Fi network`);
    await this.o.wifi.write(target);
    log(`ADB over Wi-Fi is on at ${target}; the cable is no longer needed`);
    return target;
  }

  private async wifiAddress(serial: string): Promise<string | null> {
    const result = await this.run(['-s', serial, 'shell', 'ip', '-f', 'inet', 'addr', 'show', 'wlan0']);
    return /inet (\d{1,3}(?:\.\d{1,3}){3})\//.exec(result.stdout)?.[1] ?? null;
  }

  private runtimeComponent(runtime: HeadsetRuntime): string {
    const name = /^[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+$/;
    if (!name.test(runtime.packageId) || !name.test(runtime.activity)) throw new HeadsetError('Invalid headset runtime activity');
    return `${runtime.packageId}/${runtime.activity}`;
  }

  async runtimeVersion(serial: string, runtime: HeadsetRuntime): Promise<string | null> {
    return (await this.runtimeInstallation(serial, runtime, false))?.version ?? null;
  }

  /** Package metadata distinguishes installations, not terms acceptance. Only an observed immersive frame can do that. */
  async runtimeInstallation(serial: string, runtime: HeadsetRuntime, track = true): Promise<{ version: string; key?: string } | null> {
    this.runtimeComponent(runtime);
    const result = await this.run(['-s', serial, 'shell', 'dumpsys', 'package', runtime.packageId]);
    if (result.code !== 0 || result.stderr.trim()) throw new HeadsetError(`Could not check the immersive headset runtime: ${said(result)}`);
    if (/^Unable to find package(?=[: \t])/m.test(result.stdout)) return null;
    const version = /^\s*versionName=([^\s]+)\s*$/m.exec(result.stdout)?.[1];
    if (!version) throw new HeadsetError('The headset did not report an immersive runtime version');
    if (!track || version !== runtime.version) return { version };
    const prop = (name: string) => new RegExp(`^\\s*${name}=([^\\r\\n]+)`, 'm').exec(result.stdout)?.[1]?.trim();
    const install = [prop('firstInstallTime'), prop('lastUpdateTime'), prop('codePath')];
    if (!install.some(Boolean)) return { version }; // Never reuse a receipt for an unknown installation.
    const physical = await this.run(['-s', serial, 'shell', 'getprop', 'ro.serialno']).catch(() => null);
    const id = physical?.code === 0 && !physical.stderr.trim() && /^[a-z0-9][a-z0-9_.-]{3,63}$/i.test(physical.stdout.trim()) && !/^unknown$/i.test(physical.stdout.trim()) ? physical.stdout.trim() : null;
    const identity = id ?? (!WIFI_SERIAL.test(serial) ? serial : null);
    return { version, ...(identity ? { key: createHash('sha256').update(JSON.stringify([identity, runtime.packageId, version, ...install])).digest('hex') } : {}) };
  }

  async installRuntime(receipt: string, runtime: HeadsetRuntime, log: (line: string) => void, signal?: AbortSignal): Promise<void> {
    const device = (await this.devices()).find(item => item.state === 'device' && deviceReceipt(item.serial) === receipt);
    if (!device) throw new HeadsetError('The headset chosen for setup is no longer connected');
    const serial = device.serial;
    if (await this.runtimeVersion(serial, runtime) !== null) throw new HeadsetError('The headset already has an immersive runtime; it was not replaced');
    await runtime.withInstaller({ log, signal, install: async apk => {
      signal?.throwIfAborted();
      // Android replaces by default, even without -r. -R preserves an install that appeared during the download.
      const result = await this.run(['-s', serial, 'install', '-R', apk], { timeoutMs: 180_000 });
      if (result.code !== 0 || !/^Success\s*$/m.test(result.stdout)) throw new HeadsetError(`The immersive runtime was not installed: ${said(result)}`);
    } });
    if (await this.runtimeVersion(serial, runtime) !== runtime.version) throw new HeadsetError('The headset did not report the installed runtime version');
    signal?.throwIfAborted();
    const open = await this.run(['-s', serial, 'shell', 'am', 'start', '-a', 'android.intent.action.MAIN', '-n', this.runtimeComponent(runtime)]);
    if (open.code !== 0 || /error|exception/i.test(open.stdout + open.stderr)) throw new HeadsetError('The runtime installed, but Android could not open its one-time setup');
    log('Finish the runtime’s terms and privacy setup once on the headset before using Run.');
  }

  /** The process that stands for the running app: adb's log stream for the Quest, which ends when the Quest is unplugged. */
  hold(serial: string): ChildProcess {
    if (!this.o.hold) throw new HeadsetError(NO_TOOLS);
    return this.o.hold(serial);
  }

  /** Makes the PC's ports the Quest's own `127.0.0.1` ports, so the page is a local, secure address there. */
  async reverse(serial: string, ports: readonly number[]): Promise<void> {
    const owned: number[] = [];
    try {
      for (const port of new Set(ports)) {
        const done = await this.run(['-s', serial, 'reverse', '--no-rebind', `tcp:${port}`, `tcp:${port}`]);
        if (done.code !== 0) throw new HeadsetError(`adb reverse for port ${port} failed: ${said(done)}`);
        owned.push(port);
      }
    } catch (error) { await this.unreverse(serial, owned); throw error; }
  }
  async unreverse(serial: string, ports: readonly number[]): Promise<void> {
    if (!ports.length) return;
    const listed = await this.run(['-s', serial, 'reverse', '--list']).catch(() => null);
    if (listed?.code !== 0) return; // Disconnected or unconfirmed: never remove another owner's mapping.
    const tuples = listed.stdout.trim().split(/\r?\n/).map(line => line.trim().split(/\s+/).slice(-2).join(' '));
    for (const port of new Set(ports)) {
      const address = `tcp:${port}`;
      if (tuples.includes(`${address} ${address}`)) await this.run(['-s', serial, 'reverse', '--remove', address]).catch(() => undefined);
    }
  }

  /** Preference order is product policy, not a saved app setting. Check only the chosen Quest. */
  async selectLaunch(serial: string): Promise<HeadsetLaunch> {
    for (const lane of HEADSET_LAUNCHES) {
      const result = await this.run(['-s', serial, 'shell', 'pm', 'path', lane.packageId]);
      if (result.code === 0 && /^package:\/[^\r\n]+/m.test(result.stdout)) return lane;
      if (result.stderr.trim() || result.stdout.trim()) throw new HeadsetError(`Could not check for ${lane.label} on the selected headset`);
    }
    throw new HeadsetError('Meta Browser is not available on the selected headset');
  }

  async open(serial: string, address: URL, lane: HeadsetLaunch): Promise<void> {
    if (address.protocol !== 'http:' || address.hostname !== '127.0.0.1' || !address.port || address.username || address.password)
      throw new HeadsetError('Headset Run accepts only a local development address');
    const result = await this.run(['-s', serial, 'shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW',
      '-p', lane.packageId, '-d', shellQuote(address.href)]);
    // Android can echo the private run URL; never put the raw reply in a notice or a log.
    if (result.code !== 0 || !/^Status:\s*ok\s*$/m.test(result.stdout) || /^(?:Error|Exception|Status:\s*timeout)/mi.test(result.stdout + '\n' + result.stderr))
      throw new HeadsetError(`Android did not open ${lane.label}. Check that the selected headset is ready.`);
  }

  async launch(serial: string, address: URL, runtime: HeadsetRuntime): Promise<void> {
    if (address.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(address.hostname) || !address.port || address.username || address.password)
      throw new HeadsetError('The immersive runtime accepts only the panel’s local development address');
    const extras = Object.entries(runtime.launchOptions).flatMap(([key, value]) => {
      if (!/^[a-z][a-z0-9_]{0,80}$/.test(key) || typeof value !== 'boolean' && (typeof value !== 'string' || value.length > 200))
        throw new HeadsetError('Invalid immersive runtime launch option');
      return typeof value === 'boolean' ? ['--ez', key, String(value)] : ['--es', key, shellQuote(value)];
    });
    const result = await this.run(['-s', serial, 'shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW',
      '-n', this.runtimeComponent(runtime), '-d', shellQuote(address.href), ...extras]);
    // Android echoes the intent (including its per-run receipt) in stdout and in some errors.
    if (result.code !== 0 || !/^Status:\s*ok\s*$/m.test(result.stdout) || /^(?:Error|Exception|Status:\s*timeout)/mi.test(result.stdout + '\n' + result.stderr))
      throw new HeadsetError('Android did not start the immersive runtime. Check that the selected headset is ready and the runtime is installed.');
  }

  async closePage(serial: string, runtime: HeadsetRuntime): Promise<void> {
    this.runtimeComponent(runtime);
    await this.run(['-s', serial, 'shell', 'am', 'force-stop', runtime.packageId]).catch(() => undefined);
  }
}

export const adbHolder = (exe: string): NonNullable<HeadsetLinkOptions['hold']> =>
  serial => spawn(exe, ['-s', serial, 'logcat', '-T', '1', '-s', 'xr-build-run:S'], { windowsHide: true, stdio: 'ignore' });

/** The Wi-Fi address file in the panel's data folder. */
export function wifiAddressFile(file: string): HeadsetLinkOptions['wifi'] {
  return {
    async read() { try { const text = JSON.parse(await fs.readFile(file, 'utf8'))?.address; return typeof text === 'string' && WIFI_SERIAL.test(text) ? text : null; } catch { return null; } },
    async write(address) { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, JSON.stringify({ address }) + '\n'); },
  };
}
