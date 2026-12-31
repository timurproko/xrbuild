// Runs an app on a Meta Quest through adb: finds the one authorized Quest on a USB cable or ADB over Wi-Fi, carries the
// panel's ports to it with `adb reverse`, and opens Meta Browser. The adb is one Headset setup
// installed (its platform-tools step, else its Android SDK's platform-tools); no adb found on PATH or installed with another
// tool is ever used.
import { createHash } from 'node:crypto';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { HEADSET_ANDROID_TOOLS_SETUP as NO_TOOLS, HEADSET_CABLE_FIRST as PLUG_IN, HEADSET_WIFI_FIRST as WIFI_FIRST,
  HEADSET_BROWSER_UNAVAILABLE, HEADSET_MULTIPLE, HEADSET_WIFI_WAITING, headsetDebugging } from '../ui/shared/models/headset-notices.ts';
import { HEADSET_RUNTIME_ID, HEADSET_RUNTIME_ORIGIN, HEADSET_RUNTIME_PORT } from './headset-runtime-gateway.ts';
import { headsetStep, type HeadsetRunTiming } from './headset-run-timing.ts';

export type HeadsetConnection = 'cable' | 'wifi';
export const isHeadsetConnection = (value: unknown): value is HeadsetConnection => value === 'cable' || value === 'wifi';
/** adb's TCP port on the Quest once `adb tcpip` switched it on. */
export const WIFI_PORT = 5555;

export interface AdbResult { code: number; stdout: string; stderr: string; transportFailure?: 'timeout' | 'process' }
/** One adb call. Tests replace it with a stand-in that answers like a Quest. */
export type AdbRun = (args: string[], options?: { timeoutMs?: number }) => Promise<AdbResult>;

export interface AdbDevice { serial: string; state: string; model: string; product: string; transport: 'usb' | 'wifi'; transportId?: string }
export interface Quest { serial: string; name: string; transport: 'usb' | 'wifi' }
/**
 * What the Run tab shows: the Quest (or none) and, when Run cannot start, why. `problem` marks a reason to fix before any
 * Quest can be found or used (no adb, adb failing, USB debugging not allowed, several Quests), which the Run tab shows in
 * the open; a Quest that is simply not plugged in is not one. `waiting` marks a Quest this PC reached over Wi-Fi before that
 * does not answer now: Play may still start, and waits for it.
 */
export interface HeadsetStatus {
  tools: boolean; quest: { name: string; transport: 'usb' | 'wifi'; asleep?: true } | null; reason: string | null; problem: boolean; setup?: HeadsetToolsSetup;
  waiting?: true;
  runtime?: { installed: boolean; termsUrl: string; reason?: string; outdated?: boolean };
}
export interface HeadsetToolsSetup { label: string; detail?: string; termsUrl?: string }

export type HeadsetTabClose = 'closed' | 'absent' | 'ambiguous' | 'unavailable';

interface BrowserPage { id: string; url: string }
interface BrowserTabs {
  list(): Promise<BrowserPage[]>;
  close(id: string): Promise<HeadsetTabClose>;
  remaining(): number;
}
// Chromium's built-in new-tab URLs. about:blank is not proof of emptiness: an opener can write a live document into it.
const BROWSER_NEW_TABS = new Set(['chrome://newtab', 'chrome://newtab/', 'chrome-native://newtab', 'chrome-native://newtab/']);
const TARGET_ID = /^[a-zA-Z0-9_-]{1,128}$/;
class AmbiguousBrowserInventory extends Error {}

export interface HeadsetLaunch {
  readonly id: string;
  readonly label: string;
  readonly packageId: string;
  readonly entry: 'manual' | 'runtime';
  readonly debugSocket: string;
}

const META_BROWSER: HeadsetLaunch = Object.freeze({ id: 'meta-browser', label: 'Meta Browser', packageId: 'com.oculus.browser', entry: 'manual', debugSocket: 'localabstract:chrome_devtools_remote' });
const HEADSET_LAUNCHES = [META_BROWSER] as const;
export const XR_BUILD_DEV: HeadsetLaunch = Object.freeze({ id: 'xr-build-dev', label: 'XR Build Dev', packageId: HEADSET_RUNTIME_ID, entry: 'runtime', debugSocket: META_BROWSER.debugSocket });
export const FOREIGN_RUNTIME = 'This Quest already has XR Build Dev signed by another PC. Use the original signing identity or remove that copy yourself before installing. Meta Browser Run is still available.';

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
    devices.push({ serial: match[1], state: match[2], model: fields.model ?? '', product: fields.product ?? fields.device ?? '', transport: WIFI_SERIAL.test(match[1]) ? 'wifi' : 'usb', transportId: fields.transport_id });
  }
  return devices;
}
const isQuest = (device: AdbDevice) => /^Quest/i.test(device.model) || QUEST_PRODUCTS.has(device.product);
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

export function execAdb(exe: string, prefix: readonly string[] = []): AdbRun {
  return (args, { timeoutMs = 15_000 } = {}) => new Promise(resolve => {
    execFile(exe, [...prefix, ...args], { windowsHide: true, timeout: timeoutMs, maxBuffer: 4 << 20, encoding: 'utf8' }, (error, stdout, stderr) => {
      // A child exit is not a spawn error: e.g. pm path returns exit 1 with genuinely empty streams for an absent app.
      // Never use Node's error.message as stderr: it can contain the complete command, including the serial and Run URL.
      const exit = error && typeof error.code === 'number' && !error.killed && !error.signal ? Number(error.code) : undefined;
      const transportFailure = error && exit === undefined ? error.killed && error.code !== 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'timeout' : 'process' : undefined;
      resolve({ code: error ? exit ?? -1 : 0, stdout: String(stdout), stderr: String(stderr), ...(transportFailure ? { transportFailure } : {}) });
    });
  });
}

/** Meta's capture service and the folder it writes to; both are Meta's, not a documented interface. */
const QUEST_CAPTURE_SERVICE = 'com.oculus.metacam/.capture.CaptureService';
const QUEST_SCREENSHOTS = '/sdcard/Oculus/Screenshots';
const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const wifiUnreachable = () => 'Could not reach the Quest; check that the PC and the Quest are on the same network';
const ALLOW_WIFI = 'Allow debugging on the Quest to connect over Wi-Fi';
/** adb labels may contain the selected address or serial; retain only a bounded status. */
const said = (result: AdbResult) => result.transportFailure === 'timeout' ? 'ADB timed out' : result.transportFailure ? 'ADB could not run'
  : /cannot rebind/i.test(result.stderr + result.stdout) ? 'cannot rebind an existing socket' : `adb exited with ${result.code}`;
const withoutDaemonNotices = (text: string) => text.split(/\r?\n/).map(line => line.trim()).filter(line => !/^\* daemon (?:not running; starting now(?: at tcp:\d+)?|started successfully)\s*\*?$/i.test(line)).join('\n').trim();
const absentPackage = (result: AdbResult, output: string, diagnostics: string) => !result.transportFailure && (result.code === 1 || result.code === 0) && !output && !diagnostics;
// adb's words for a transport that is gone, offline or still coming up. Authorization and "more than one device" are not among them.
const TRANSPORT_LOST = /no devices?\/emulators? found|no devices? found|device[^\n]*\b(?:not found|offline|disconnected)\b|\btransport[^\n]*\b(?:offline|closed|not found|reset)\b/i;
const TRANSPORT_RECONNECTING = /connection reset|broken pipe|protocol fault|device being connected|error:\s*closed|cannot connect to daemon|server (?:is )?(?:out of date|starting)/i;
const linkLost = (result: AdbResult) => result.transportFailure === 'timeout'
  || TRANSPORT_LOST.test(result.stdout + '\n' + result.stderr) || TRANSPORT_RECONNECTING.test(result.stdout + '\n' + result.stderr);
const LINK_LOST_MESSAGE = 'The Quest disconnected or is offline. Reconnect it and try again.';
export class HeadsetError extends Error {}
/**
 * The selected Quest did not answer: its transport is offline, dropped or not ready yet. Over Wi-Fi, Play waits for that same
 * Quest; any other reply, an authorization or configuration one included, is a plain HeadsetError and ends Play.
 */
export class HeadsetUnreachable extends HeadsetError {
  /** The adb serial that did not answer, when the failure names one. */
  readonly serial?: string;
  constructor(serial?: string, message = LINK_LOST_MESSAGE) { super(message); if (serial) this.serial = serial; }
}
/** Whether the headset can take an app now. `unknown` is any reading that does not settle it: Play then starts as before. */
export type HeadsetPower = 'awake' | 'asleep' | 'unknown';
export interface HeadsetPowerReading { state: HeadsetPower; /** Only words from the lists below, for the log: never other device text. */ words: string }
const ANDROID_WAKEFULNESS = ['awake', 'asleep', 'dozing', 'dreaming'], META_POWER = ['sleep', 'standby', 'running'];
/**
 * Android's `mWakefulness` and Meta's power state words in one `dumpsys power` text. One known sleeping word wins: Meta's
 * STANDBY showed in logs between SLEEP and RUNNING and is treated as not awake, so only RUNNING (or Android Awake with no
 * Meta state) counts as awake. A word outside the known ones settles nothing.
 */
export function readHeadsetPower(text: string): HeadsetPowerReading {
  const found = /\bmWakefulness=(\w+)/.exec(text)?.[1]?.toLowerCase();
  const wakefulness = found && ANDROID_WAKEFULNESS.includes(found) ? found : undefined;
  const meta = /(?:vr)?power[ _]?state\W+(sleep|standby|running)\b/i.exec(text)?.[1]?.toLowerCase();
  const words = [wakefulness, meta].filter(Boolean).join('/') || 'unrecognized';
  if (meta === 'sleep' || meta === 'standby' || wakefulness === 'asleep' || wakefulness === 'dozing') return { state: 'asleep', words };
  if (meta === 'running' || wakefulness === 'awake') return { state: 'awake', words };
  return { state: 'unknown', words };
}
export const parseHeadsetPower = (text: string): HeadsetPower => readHeadsetPower(text).state;
/** Meta's documented commands for the proximity sensor. Both are broadcasts the headset's power service reads. */
const PROXIMITY_CLOSE = 'com.oculus.vrpowermanager.prox_close';
const PROXIMITY_AUTOMATIC = 'com.oculus.vrpowermanager.automation_disable';

const META_BROWSER_PROCESS = 'com.oculus.browser';
const XR_CUSTOM_TAB = `${META_BROWSER_PROCESS}/${META_BROWSER_PROCESS}.WebXRCustomTabActivity`;

/** A fresh fatal Android crash of the immersive activity, not a missing pid, quiet socket, or slow/sleeping launch. */
export function isHeadsetLaunchCrash(log: string, since: number): boolean {
  const attempts = new Map<string, boolean>();
  for (const line of log.split(/\r?\n/)) {
    const record = /^\s*(\d{10}\.\d{3,9})\s+(\d+)\s+\d+\s+E\s+AndroidRuntime:\s*(.*)$/.exec(line);
    if (!record || Number(record[1]) <= since) continue;
    const pid = record[2], message = record[3];
    if (/^FATAL EXCEPTION:/.test(message)) attempts.set(pid, false);
    else if (message === `Process: ${META_BROWSER_PROCESS}, PID: ${pid}` && attempts.has(pid)) attempts.set(pid, true);
    else if (attempts.get(pid) && ['start', 'resume', 'destroy'].some(event => message.includes(`Unable to ${event} activity {${XR_CUSTOM_TAB}}:`))) return true;
  }
  return false;
}
/** Only fixed diagnostics. Safe to echo into the install job even if adb returned a serial or socket path. */
export class RuntimePackageLookupError extends HeadsetError {
  /** Set when the lookup failed because the Quest did not answer, not because of what it said. */
  readonly unreachable: boolean;
  constructor(message: string, unreachable = false) { super(message); this.unreachable = unreachable; }
}
/** Whether a failure is the Quest not answering, which Play over Wi-Fi waits out, rather than an answer that ends Play. */
export const headsetUnreachable = (error: unknown) => error instanceof HeadsetUnreachable || (error instanceof RuntimePackageLookupError && error.unreachable);

const CABLE_READ_MS = 1_200;
const CABLE_CONFIRM_MS = 200;
class DeviceInventoryError extends HeadsetError {
  readonly retryable: boolean;
  constructor(result: AdbResult) {
    super(`adb could not list devices: ${said(result)}`);
    this.retryable = result.transportFailure === 'timeout' || (!result.transportFailure &&
      /daemon (?:not running|started|is starting)|server (?:is )?(?:out of date|starting)|connection reset|broken pipe|protocol fault/i.test(`${result.stdout}\n${result.stderr}`));
  }
}
const cableDevices = (devices: AdbDevice[]) => devices.filter(device => device.transport === 'usb');
const cableBlocker = (device: AdbDevice) => device.state === 'unauthorized' || device.state === 'no permissions'
  ? headsetDebugging(device.state)
  : `The Quest cable connection is ${device.state}. Check the cable and try again.`;

/**
 * What the Quest's capture service said about syncing one capture to the wearer's Meta account, in fixed words only: the
 * setting, event names of the shape `media_sync_*` or `auto_sync_*`, and when each came. No log line, account, file name or
 * address ever leaves the parser.
 */
export interface MediaSyncEvent {
  name: string;
  /** Seconds after the capture, on the headset's clock. */
  seconds: number;
  /** Against the moment XR Build removed the headset's file; null when no file was removed. */
  removal: 'before' | 'after' | null;
}
export interface MediaSyncReading {
  preference: 'on' | 'off' | 'unread';
  events: MediaSyncEvent[];
  /** The headset clock (epoch seconds) taken just before the capture, to read the same window again later; null when unreadable. */
  since: string | null;
  /** Seconds from the capture to the removal of the headset's file; null when none was removed. */
  removedAfter: number | null;
}
/** The headset's clock just before a capture, and this PC's clock (ms) at that moment. */
export interface MediaSyncClock { headset: string; pcAt: number }
/** A reading that runs after its photo: `stop` ends it; `until` (a later capture's clock) makes it read once more up to that moment. */
export interface MediaSyncFollower { stop: AbortController; until: string | null }
export const UNREAD_MEDIA_SYNC: MediaSyncReading = { preference: 'unread', events: [], since: null, removedAfter: null };
export const MEDIA_SYNC_UPLOADED = 'media_sync_succeed';
const MEDIA_SYNC_DONE = [MEDIA_SYNC_UPLOADED, 'auto_sync_not_allow'];
const MEDIA_SYNC_FILTER = 'media sync preference is enabled: (true|false)|(media|auto)_sync_[a-z_]+';
const EPOCH = /^\s*(\d{9,11}\.\d{3})\s/;
const EVENT_NAME = /^(?:media|auto)_sync_[a-z_]{2,40}$/;
/** An epoch-seconds clock as adb prints it, which `logcat -T` takes back unchanged. */
export const isHeadsetClock = (value: unknown): value is string => typeof value === 'string' && /^\d{9,11}\.\d{3}$/.test(value);

/** Reads `logcat -v epoch` text from `since` (epoch seconds) on; `removedAfter` is seconds after `since`; `until` is on the same clock. */
export function parseMediaSync(text: string, window: { since: string | null; removedAfter?: number | null; until?: number | null }): MediaSyncReading {
  const since = window.since ? Number(window.since) : null;
  let preference: MediaSyncReading['preference'] = 'unread';
  const events: MediaSyncEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    const at = EPOCH.exec(line)?.[1];
    if (!at) continue;
    const time = Number(at);
    if ((since !== null && time < since) || (window.until != null && time >= window.until)) continue;
    const said = /media sync preference is enabled: (true|false)/.exec(line)?.[1];
    if (said) preference = said === 'true' ? 'on' : 'off';
    for (const match of line.matchAll(/(?<![A-Za-z0-9_])(?:media|auto)_sync_[a-z_]+/g)) {
      const name = match[0].replace(/_+$/, '');
      if (!EVENT_NAME.test(name)) continue;
      events.push({ name, seconds: since === null ? 0 : Math.max(0, Math.round((time - since) * 10) / 10), removal: window.removedAfter == null || since === null ? null : time - since < window.removedAfter ? 'before' : 'after' });
    }
  }
  const removedAfter = window.removedAfter == null ? null : Math.max(0, Math.round(window.removedAfter * 10) / 10);
  return { preference, events, since: window.since, removedAfter };
}

export interface HeadsetLinkOptions {
  /** The adb Headset setup installed, or null while it has installed none. */
  run: AdbRun | null;
  /** The Wi-Fi address of the Quest from its last Wi-Fi setup, kept on this PC. */
  wifi: { read(): Promise<string | null>; write(address: string): Promise<void> };
  /** A long-lived process that ends when the Quest goes away; it is the run the panel's Stop ends. */
  hold?: (serial: string) => ChildProcess;
  cableTransition?: (finished: boolean) => void;
}

export class HeadsetLink {
  private readonly o: HeadsetLinkOptions;
  constructor(options: HeadsetLinkOptions) { this.o = options; }
  private readonly followers = new Set<MediaSyncFollower>();
  /** Ends every media sync reading still running; the run or the panel is going away. Each resolves with what it had read. */
  cancelMediaSync(): void { for (const follower of this.followers) follower.stop.abort(); }
  private get run(): AdbRun { if (!this.o.run) throw new HeadsetError(NO_TOOLS); return this.o.run; }

  private async devices(timeoutMs?: number): Promise<AdbDevice[]> {
    const result = await this.run(['devices', '-l'], { timeoutMs });
    if (result.code !== 0) throw new DeviceInventoryError(result);
    // adb learns a device's model only once the device allows USB debugging, so a Quest still asking lists none.
    return parseDevices(result.stdout).filter(device => isQuest(device) || device.state !== 'device');
  }

  private async readCable(): Promise<AdbDevice[]> {
    try {
      const first = cableDevices(await this.devices(CABLE_READ_MS));
      if (first.some(device => device.state === 'device' || device.state === 'unauthorized' || device.state === 'no permissions')) return first;
    } catch (error) {
      if (!(error instanceof DeviceInventoryError) || !error.retryable) throw error;
    }
    // ADB can momentarily omit or list a restarting transport as offline. Only fresh inventory can admit a Run.
    await sleep(CABLE_CONFIRM_MS);
    return cableDevices(await this.devices(CABLE_READ_MS));
  }

  private async tryWifi(address: string, timeoutMs: number): Promise<boolean> {
    const result = await this.run(['connect', address], { timeoutMs });
    if (/failed to authenticate|authentication failed|\bunauthorized\b/i.test(result.stdout + '\n' + result.stderr))
      throw new HeadsetError(ALLOW_WIFI);
    return result.code === 0 && /^(?:already )?connected to /im.test(result.stdout);
  }

  private wifiDevice(quests: AdbDevice[]): AdbDevice | undefined {
    const wifi = quests.filter(device => device.transport === 'wifi' && device.state === 'device');
    if (wifi.length > 1) throw new HeadsetError('More than one Quest is connected over Wi-Fi; disconnect the ones you do not want to run on');
    return wifi[0];
  }

  /**
   * A successful adb connect can precede the device coming online. Never substitute the USB serial. A remembered Quest that
   * stays offline is unreachable, which Play waits out; one set up through the cable just now is a plain failure. `bound`
   * looks for `target` alone, so another Quest on Wi-Fi neither replaces it nor makes it ambiguous.
   */
  private async confirmedWifi(target: string, reached: 'setup' | 'remembered' | 'bound'): Promise<AdbDevice> {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt) await sleep(250);
      const quests = await this.devices();
      const wanted = reached === 'bound' ? quests.find(device => device.serial === target && device.state === 'device') : this.wifiDevice(quests);
      if (wanted?.serial === target) return wanted;
      if (quests.some(device => device.serial === target && device.state === 'unauthorized')) throw new HeadsetError(ALLOW_WIFI);
    }
    if (reached !== 'setup') throw new HeadsetUnreachable(target);
    throw new HeadsetError('ADB reached the Quest over Wi-Fi, but the connection did not become ready. Check debugging and try again.');
  }

  /** The one Quest the chosen connection can use, with the reason it cannot be used when there is none. */
  async status(connection: HeadsetConnection, runtime?: (device: AdbDevice) => Promise<HeadsetStatus['runtime']>, confirmed?: (device: AdbDevice) => void): Promise<HeadsetStatus> {
    if (!this.o.run) return { tools: false, quest: null, reason: NO_TOOLS, problem: true };
    let quests: AdbDevice[], remembered: string | null = null;
    try {
      quests = await (connection === 'cable' ? this.readCable() : this.devices());
      if (connection === 'wifi' && !quests.some(device => device.transport === 'wifi' && device.state === 'device')) {
        remembered = await this.o.wifi.read();
        if (remembered && await this.tryWifi(remembered, 3_000)) quests = await this.devices();
      }
    } catch (error) { return { tools: true, quest: null, reason: (error as Error).message, problem: true }; }
    const usable = quests.filter(device => device.state === 'device');
    const wanted = connection === 'wifi' ? usable.filter(device => device.transport === 'wifi') : usable.filter(device => device.transport === 'usb');
    // Wi-Fi is switched on through the cable once, so a Quest on the cable is already good enough to run.
    const candidates = wanted.length || connection === 'cable' ? wanted : usable.filter(device => device.transport === 'usb');
    if (candidates.length > 1) return { tools: true, quest: null, reason: HEADSET_MULTIPLE, problem: true };
    if (candidates.length === 1) {
      const device = candidates[0];
      if (connection === 'cable') confirmed?.(device);
      const asleep = connection === 'cable' && await this.power(device.serial) === 'asleep';
      const quest: NonNullable<HeadsetStatus['quest']> = {
        name: questName(device), transport: device.transport, ...(asleep ? { asleep: true } : {}),
      };
      try { await this.selectLaunch(device.serial, connection === 'cable' ? 3_000 : undefined); }
      catch (error) { return { tools: true, quest, reason: (error as Error).message, problem: true }; }
      const optional = await runtime?.(device).catch(() => undefined);
      return { tools: true, quest, reason: null, problem: false, ...(optional ? { runtime: optional } : {}) };
    }
    // A remembered Wi-Fi Quest can be out of reach without refusing debugging. Only Play waits for it.
    const blocked = quests.find(device => device.state !== 'device' && (device.serial !== remembered || device.state === 'unauthorized'));
    if (blocked) return { tools: true, quest: null, reason: connection === 'cable' ? cableBlocker(blocked) : headsetDebugging(blocked.state), problem: true };
    if (connection === 'wifi' && remembered) return { tools: true, quest: null, reason: HEADSET_WIFI_WAITING, problem: false, waiting: true };
    return { tools: true, quest: null, reason: connection === 'wifi' ? WIFI_FIRST : PLUG_IN, problem: false };
  }

  async reconnectOfflineCable(serial: string | null, idle: () => boolean): Promise<void> {
    if (!serial || !this.o.run) return;
    const inventory = await this.run(['devices', '-l'], { timeoutMs: CABLE_READ_MS });
    if (inventory.code !== 0) throw new DeviceInventoryError(inventory);
    const devices = cableDevices(parseDevices(inventory.stdout));
    if (devices.length !== 1 || devices[0].serial !== serial || devices[0].state !== 'offline' || !idle()) return;
    await this.run(['-s', serial, 'reconnect'], { timeoutMs: 3_000 });
  }

  /** A warm hint may use only an already connected, unambiguous transport. Never enables ADB over Wi-Fi. */
  async existingTransport(connection: HeadsetConnection): Promise<{ serial: string; id: string } | null> {
    const ready = (await this.devices(850)).filter(device => device.state === 'device' && device.transport === (connection === 'wifi' ? 'wifi' : 'usb'));
    const id = ready[0]?.transportId;
    return ready.length === 1 && id ? { serial: ready[0].serial, id } : null;
  }

  async rememberWifi(serial: string): Promise<void> {
    if (await this.o.wifi.read() !== serial) await this.o.wifi.write(serial);
  }

  /**
   * The serial to run on. Prefer the already active or listening Wi-Fi transport before restarting adbd through USB. A
   * remembered Wi-Fi Quest that does not answer, with no cable to set Wi-Fi up again, throws HeadsetUnreachable naming its
   * address; `bound` then reaches only that address.
   */
  async connect(connection: HeadsetConnection, log: (line: string) => void, timing?: HeadsetRunTiming, bound?: string): Promise<string> {
    if (connection === 'wifi' && bound) {
      const listed = (await headsetStep(timing, 'Android device inventory', () => this.devices())).find(device => device.serial === bound);
      if (listed?.state === 'unauthorized') throw new HeadsetError(ALLOW_WIFI);
      const device = listed?.state === 'device' ? listed : await headsetStep(timing, 'reconnect remembered Wi-Fi', () => this.tryWifi(bound, 3_000))
        ? await headsetStep(timing, 'confirm Wi-Fi transport', () => this.confirmedWifi(bound, 'bound')) : null;
      if (!device) throw new HeadsetUnreachable(bound);
      log(`Running on ${questName(device)} over Wi-Fi`);
      return device.serial;
    }
    const quests = await headsetStep(timing, 'Android device inventory', () => connection === 'cable' ? this.readCable() : this.devices());
    const ready = quests.filter(device => device.state === 'device');
    if (connection === 'cable') {
      if (ready.length > 1) throw new HeadsetError('More than one Quest is connected by cable; unplug the ones you do not want to run on');
      if (!ready.length) throw new HeadsetError(quests[0] ? cableBlocker(quests[0]) : PLUG_IN);
      log(`Running on ${questName(ready[0])} over the cable`);
      return ready[0].serial;
    }
    const wifi = this.wifiDevice(ready), remembered = await this.o.wifi.read();
    const finish = async (device: AdbDevice) => {
      if (device.serial !== remembered) await this.o.wifi.write(device.serial);
      log(`Running on ${questName(device)} over Wi-Fi`);
      return device.serial;
    };
    if (wifi) return finish(wifi);
    if (remembered && await headsetStep(timing, 'reconnect remembered Wi-Fi', () => this.tryWifi(remembered, 3_000)))
      return finish(await headsetStep(timing, 'confirm Wi-Fi transport', () => this.confirmedWifi(remembered, 'remembered')));
    const usb = ready.filter(device => device.transport === 'usb');
    if (usb.length > 1) throw new HeadsetError(HEADSET_MULTIPLE);
    if (!usb.length) {
      if (!remembered) throw new HeadsetError(WIFI_FIRST);
      if (quests.some(device => device.serial === remembered && device.state === 'unauthorized')) throw new HeadsetError(ALLOW_WIFI);
      throw new HeadsetUnreachable(remembered, wifiUnreachable());
    }
    const serial = usb[0].serial;
    // Read wlan0 while USB is still available. tcpip restarts adbd and briefly removes the USB transport.
    const address = await headsetStep(timing, 'read wireless interface over USB', () => this.wifiAddress(serial));
    if (!address) throw new HeadsetError('The Quest has no Wi-Fi address; join it to the same network as this PC');
    const target = `${address}:${WIFI_PORT}`;
    // A saved address just failed above. Only try again before switching adbd if USB found a different target.
    if (target !== remembered && await headsetStep(timing, 'connect to USB-discovered Wi-Fi', () => this.tryWifi(target, 3_000)))
      return finish(await headsetStep(timing, 'confirm Wi-Fi transport', () => this.confirmedWifi(target, 'setup')));
    log('Turning on ADB over Wi-Fi through the cable');
    this.o.cableTransition?.(false);
    let tcpip: AdbResult;
    try { tcpip = await headsetStep(timing, 'enable Wi-Fi ADB over USB', () => this.run(['-s', serial, 'tcpip', String(WIFI_PORT)])); }
    finally { this.o.cableTransition?.(true); }
    if (tcpip.code !== 0) throw new HeadsetError(`The Quest did not switch to ADB over Wi-Fi: ${said(tcpip)}`);
    // Let adbd return before retrying. If USB stays gone, the known address still allows the Wi-Fi attempt.
    await headsetStep(timing, 'wait for Android after switching ADB', () => this.run(['-s', serial, 'wait-for-device'], { timeoutMs: 3_000 }).catch(() => undefined));
    return headsetStep(timing, 'connect after switching ADB', async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        if (attempt) await sleep(1_000);
        if (await this.tryWifi(target, 8_000)) return finish(await this.confirmedWifi(target, 'setup'));
      }
      throw new HeadsetError(wifiUnreachable());
    });
  }

  private async wifiAddress(serial: string): Promise<string | null> {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await sleep(150);
      // Listing interfaces succeeds even when Wi-Fi is off and wlan0 itself does not exist.
      const result = await this.run(['-s', serial, 'shell', 'ip', '-f', 'inet', 'addr', 'show'], { timeoutMs: 1_000 }).catch(() => null);
      if (result?.code !== 0) continue;
      let wlan = false;
      for (const line of result.stdout.split(/\r?\n/)) {
        const name = /^\s*\d+:\s+([^:\s@]+)(?:@[^:\s]+)?:/.exec(line)?.[1];
        if (name) wlan = name === 'wlan0';
        const address = wlan ? /^\s*inet\s+(\S+?)\//.exec(line)?.[1] : null;
        if (address && isIPv4(address)) return address;
      }
      return null;
    }
    throw new HeadsetError('Could not read the Quest’s Wi-Fi address over USB. Check the cable and debugging, then try again.');
  }

  /** The process that stands for the running app: adb's log stream for the Quest, which ends when the Quest is unplugged. */
  hold(serial: string): ChildProcess {
    if (!this.o.hold) throw new HeadsetError(NO_TOOLS);
    return this.o.hold(serial);
  }

  /**
   * Has the Quest save what the wearer sees through its own capture service, pulls that file to `destination` and removes
   * the headset's copy. Only the one new file is touched: the wearer's other captures stay on the headset. It then reads whether
   * the capture service synced the photo to the wearer's Meta account (`readMediaSync`); that reading never fails the photo.
   */
  async captureScreenshot(serial: string, destination: string, { timeoutMs = 12_000, pollMs = 400, syncPollMs = 1_000, syncWindowMs = 8_000 } = {}): Promise<{ mediaSync: Promise<MediaSyncReading> }> {
    const list = async () => {
      const reply = await this.run(['-s', serial, 'shell', 'ls', '-1', QUEST_SCREENSHOTS], { timeoutMs: 4_000 });
      // A headset that never took a screenshot has no folder yet.
      if (reply.code !== 0 && !/No such file/i.test(reply.stdout + reply.stderr)) throw new HeadsetError(`The Quest did not list its captures (${said(reply)})`);
      return withoutDaemonNotices(reply.stdout).split(/\r?\n/).map(line => line.trim()).filter(name => /^[\w.+=-]+\.(?:jpg|jpeg|png)$/i.test(name));
    };
    const size = async (name: string) => {
      const reply = await this.run(['-s', serial, 'shell', 'stat', '-c', '%s', shellQuote(`${QUEST_SCREENSHOTS}/${name}`)], { timeoutMs: 4_000 });
      return reply.code === 0 ? Number(withoutDaemonNotices(reply.stdout)) : 0;
    };
    const before = new Set(await list());
    const clock = await this.mediaSyncClock(serial);
    // A capture that starts ends the previous capture's reading at this clock, so two photos in a row never share a log line.
    for (const earlier of this.followers) { if (clock) earlier.until = clock.headset; earlier.stop.abort(); }
    const start = await this.run(['-s', serial, 'shell', 'am', 'startservice', '-n', QUEST_CAPTURE_SERVICE, '-a', 'TAKE_SCREENSHOT'], { timeoutMs: 6_000 });
    if (start.code !== 0 || /Error:|Unable to|not found/i.test(start.stdout + start.stderr)) throw new HeadsetError('The Quest did not accept the screenshot request. Put the headset on and try again.');
    const until = Date.now() + timeoutMs;
    let seen = null as { name: string; size: number } | null;
    while (Date.now() < until) {
      await sleep(pollMs);
      const fresh = (await list()).filter(name => !before.has(name)).sort().at(-1);
      if (!fresh) { seen = null; continue; }
      const now = await size(fresh);
      // The file is finished once two readings agree: the service writes it in place.
      if (now > 0 && seen?.name === fresh && seen.size === now) {
        const pulled = await this.run(['-s', serial, 'pull', `${QUEST_SCREENSHOTS}/${fresh}`, destination], { timeoutMs: 15_000 });
        if (pulled.code !== 0) throw new HeadsetError(`The Quest's screenshot could not be copied (${said(pulled)})`);
        await this.run(['-s', serial, 'shell', 'rm', shellQuote(`${QUEST_SCREENSHOTS}/${fresh}`)], { timeoutMs: 4_000 }).catch(() => undefined);
        // The photo is done here. The reading runs on its own: the caller keeps the promise and waits only if it must log it.
        const follower: MediaSyncFollower = { stop: new AbortController(), until: null };
        this.followers.add(follower);
        const mediaSync = this.readMediaSync(serial, clock, { removedAt: Date.now(), pollMs: syncPollMs, windowMs: syncWindowMs, follower }).catch(() => UNREAD_MEDIA_SYNC).finally(() => this.followers.delete(follower));
        return { mediaSync };
      }
      seen = { name: fresh, size: now };
    }
    throw new HeadsetError('The Quest did not save a screenshot in time. Put the headset on and try again.');
  }

  /** The headset's clock just before a capture; null when its log gives none. Call it before the capture is requested. */
  async mediaSyncClock(serial: string): Promise<MediaSyncClock | null> {
    const asked = Date.now();
    const reply = await this.run(['-s', serial, 'shell', 'logcat', '-d', '-v', 'epoch', '-t', '1'], { timeoutMs: 3_000 }).catch(() => null);
    if (!reply || reply.code !== 0) return null;
    const headset = reply.stdout.split(/\r?\n/).map(line => EPOCH.exec(line)?.[1]).filter(isHeadsetClock).at(-1);
    return headset ? { headset, pcAt: (asked + Date.now()) / 2 } : null;
  }

  /**
   * Read-only: what the capture service logged about syncing the capture made after `clock` to the wearer's Meta account. It
   * polls the headset's log each `pollMs` for up to `windowMs`, stopping at the first upload or refusal; `once` reads a single
   * time, for late uploads. `removedAt` is when XR Build removed the headset's file (PC clock, ms), or `removedAfter` that moment in seconds after the capture, and `until` the clock of the
   * next capture. Anything that does not read is `unread`.
   */
  async readMediaSync(serial: string, clock: MediaSyncClock | null, { removedAt = null, removedAfter: known = null, until = null, once = false, pollMs = 1_000, windowMs = 8_000, follower }: { removedAt?: number | null; removedAfter?: number | null; until?: string | null; once?: boolean; pollMs?: number; windowMs?: number; follower?: MediaSyncFollower } = {}): Promise<MediaSyncReading> {
    if (!clock) return UNREAD_MEDIA_SYNC;
    const removedAfter = removedAt !== null ? (removedAt - clock.pcAt) / 1000 : known;
    const read = async (): Promise<MediaSyncReading> => {
      const reply = await this.run(['-s', serial, 'shell', 'logcat', '-d', '-v', 'epoch', '-T', clock.headset, '-e', shellQuote(MEDIA_SYNC_FILTER)], { timeoutMs: 4_000 }).catch(() => null);
      return reply && reply.code === 0 ? parseMediaSync(reply.stdout, { since: clock.headset, removedAfter, until: (follower?.until ?? until) ? Number(follower?.until ?? until) : null }) : { ...UNREAD_MEDIA_SYNC, since: clock.headset };
    };
    if (once) return read();
    let reading: MediaSyncReading = { ...UNREAD_MEDIA_SYNC, since: clock.headset };
    const stop = follower?.stop.signal;
    for (const end = Date.now() + windowMs; Date.now() < end && !stop?.aborted;) {
      await wait(pollMs, undefined, stop ? { signal: stop } : undefined).catch(() => undefined);
      if (stop?.aborted && !follower?.until) break;
      reading = await read();
      if (reading.events.some(event => MEDIA_SYNC_DONE.includes(event.name))) break;
    }
    return reading;
  }

  /** Read-only. Anything that does not read cleanly is `unknown`, never a reason to wait. */
  async powerReading(serial: string): Promise<HeadsetPowerReading> {
    const reply = await this.run(['-s', serial, 'shell', 'dumpsys', 'power'], { timeoutMs: 1_200 }).catch(() => null);
    return reply && reply.code === 0 ? readHeadsetPower(reply.stdout) : { state: 'unknown', words: 'unreadable' };
  }
  async power(serial: string): Promise<HeadsetPower> { return (await this.powerReading(serial)).state; }
  /** A private fingerprint of this headset that is the same over the cable and over Wi-Fi; null when it cannot be read. */
  async identity(serial: string): Promise<string | null> {
    const reply = await this.run(['-s', serial, 'shell', 'getprop', 'ro.serialno'], { timeoutMs: 1_500 }).catch(() => null);
    const value = reply?.code === 0 ? withoutDaemonNotices(reply.stdout) : '';
    return /^[\w-]{4,64}$/.test(value) ? createHash('sha256').update(value).digest('hex').slice(0, 24) : null;
  }
  private async broadcast(serial: string, action: string): Promise<boolean> {
    const reply = await this.run(['-s', serial, 'shell', 'am', 'broadcast', '-a', action], { timeoutMs: 2_500 }).catch(() => null);
    return !!reply && reply.code === 0 && /Broadcast completed/i.test(reply.stdout);
  }
  /** Tells the headset it is being worn, so it wakes. True once the headset accepted the broadcast. */
  simulateWorn(serial: string): Promise<boolean> { return this.broadcast(serial, PROXIMITY_CLOSE); }
  /** Gives the headset back to its proximity sensor. */
  handBackProximity(serial: string): Promise<boolean> { return this.broadcast(serial, PROXIMITY_AUTOMATIC); }

  /** Makes the PC's ports the Quest's own `127.0.0.1` ports, so the page is a local, secure address there. */
  async reverse(serial: string, ports: readonly number[]): Promise<void> {
    const owned: number[] = [];
    try {
      for (const port of new Set(ports)) {
        const done = await this.run(['-s', serial, 'reverse', '--no-rebind', `tcp:${port}`, `tcp:${port}`]);
        if (done.code !== 0) throw linkLost(done) ? new HeadsetUnreachable(serial) : new HeadsetError(`adb reverse for port ${port} failed: ${said(done)}`);
        owned.push(port);
      }
    } catch (error) { await this.unreverse(serial, owned); throw error; }
  }
  async unreverse(serial: string, ports: readonly number[], deadline = Date.now() + 15_000): Promise<void> {
    if (!ports.length) return;
    const time = () => ({ timeoutMs: Math.max(100, deadline - Date.now()) });
    const listed = await this.run(['-s', serial, 'reverse', '--list'], time()).catch(() => null);
    if (listed?.code !== 0) return; // Disconnected or unconfirmed: never remove another owner's mapping.
    const tuples = listed.stdout.trim().split(/\r?\n/).map(line => line.trim().split(/\s+/).slice(-2).join(' '));
    for (const port of new Set(ports)) {
      const address = `tcp:${port}`;
      if (tuples.includes(`${address} ${address}`)) await this.run(['-s', serial, 'reverse', '--remove', address], time()).catch(() => undefined);
    }
  }

  async runtimePackage(serial: string): Promise<string | null> {
    for (let attempt = 0; ; attempt++) {
      const reply = await this.run(['-s', serial, 'shell', 'pm', 'path', HEADSET_RUNTIME_ID], { timeoutMs: 850 });
      const output = withoutDaemonNotices(reply.stdout), diagnostics = withoutDaemonNotices(reply.stderr);
      if (absentPackage(reply, output, diagnostics)) return null;
      const evidence = output + '\n' + diagnostics;
      if (/\bunauthorized\b|(?:not allowed|no permissions|permission denied|failed to authenticate)/i.test(evidence))
        throw new RuntimePackageLookupError('Quest debugging is not allowed. Put on the headset and allow USB debugging.');
      if (/more than one (?:device|emulator|transport)|ambiguous transport/i.test(evidence))
        throw new RuntimePackageLookupError('ADB found more than one device or transport. Disconnect the extra link and try again.');
      const disconnected = TRANSPORT_LOST.test(evidence);
      const timeout = reply.transportFailure === 'timeout' || /\b(?:timed out|timeout)\b/i.test(evidence);
      const reconnecting = TRANSPORT_RECONNECTING.test(evidence);
      if (disconnected || timeout || reconnecting) {
        if (attempt < 2) { await sleep(120 * (attempt + 1)); continue; }
        throw new RuntimePackageLookupError(disconnected || reconnecting ? LINK_LOST_MESSAGE : 'ADB timed out checking XR Build Dev. Check the Quest connection and try again.', true);
      }
      if (reply.transportFailure) throw new RuntimePackageLookupError('The configured Android platform-tools could not start. Check Headset setup.');
      if (reply.code === 0 && !diagnostics && /^package:\/data\/app\/[\w./=~+-]+\/base\.apk$/.test(output) && !output.includes('/../')) return output.slice('package:'.length);
      throw new RuntimePackageLookupError(`Android did not return a valid XR Build Dev package path (exit ${reply.code}). Check the Quest and try again.`);
    }
  }

  /** The existing Android tooling can compare exact APK bytes without transferring them to the PC. */
  async runtimeDigest(serial: string, remote: string): Promise<string | null> {
    if (!/^\/data\/app\/[\w./=~+-]+\/base\.apk$/.test(remote) || remote.includes('/../')) return null;
    const reply = await this.run(['-s', serial, 'shell', 'toybox', 'sha256sum', shellQuote(remote)], { timeoutMs: 850 });
    const found = /^([a-f0-9]{64})\s+(\S+)$/.exec(withoutDaemonNotices(reply.stdout));
    return reply.code === 0 && !withoutDaemonNotices(reply.stderr) && found?.[2] === remote ? found[1] : null;
  }

  async runtimeSigner(serial: string, remote: string, destination: string): Promise<void> {
    if (await this.runtimePackage(serial) !== remote) throw new HeadsetError('The installed XR Build Dev changed; try again');
    const reply = await this.run(['-s', serial, 'pull', remote, destination], { timeoutMs: 9_000 });
    if (reply.code !== 0 || await this.runtimePackage(serial) !== remote) throw new HeadsetError('Could not verify the installed XR Build Dev APK');
  }

  async installRuntime(serial: string, apk: string): Promise<void> {
    if (await this.runtimePackage(serial)) throw new HeadsetError(FOREIGN_RUNTIME);
    // Never use -r or uninstall as an implicit response to a signer mismatch.
    const reply = await this.run(['-s', serial, 'install', apk], { timeoutMs: 45_000 });
    if (!/^Success\s*$/m.test(reply.stdout) || reply.code !== 0) {
      if (/UPDATE_INCOMPATIBLE|ALREADY_EXISTS/i.test(reply.stdout + reply.stderr)) throw new HeadsetError(FOREIGN_RUNTIME);
      throw new HeadsetError('Could not install XR Build Dev on the selected Quest. Meta Browser Run is still available.');
    }
  }

  /** The installed copy's build number from Android's package dump; null when the dump does not show one. */
  async runtimeVersion(serial: string, verifiedPath: string): Promise<number | null> {
    if (await this.runtimePackage(serial) !== verifiedPath) throw new HeadsetError('The installed XR Build Dev changed; try again');
    const reply = await this.run(['-s', serial, 'shell', 'dumpsys', 'package', HEADSET_RUNTIME_ID], { timeoutMs: 2_500 });
    const found = /\bversionCode=(\d+)/.exec(withoutDaemonNotices(reply.stdout));
    return reply.code === 0 && found ? Number(found[1]) : null;
  }

  /** Removes only the verified copy of XR Build Dev; its data goes with it, as Android uninstall does. */
  async uninstallRuntime(serial: string, verifiedPath: string): Promise<void> {
    if (await this.runtimePackage(serial) !== verifiedPath) throw new HeadsetError('The installed XR Build Dev changed; try again');
    const reply = await this.run(['-s', serial, 'uninstall', HEADSET_RUNTIME_ID], { timeoutMs: 20_000 });
    if (!/^Success\s*$/m.test(reply.stdout) || reply.code !== 0) throw new HeadsetError('Could not remove XR Build Dev from the selected Quest');
  }

  async resetRuntime(serial: string, verifiedPath: string): Promise<void> {
    if (await this.runtimePackage(serial) !== verifiedPath) throw new HeadsetError('The installed XR Build Dev changed; try again');
    const result = await this.run(['-s', serial, 'shell', 'am', 'force-stop', HEADSET_RUNTIME_ID], { timeoutMs: 2_500 });
    if (result.code !== 0 || /error|exception/i.test(result.stdout + result.stderr)) throw new HeadsetError('Could not close the XR Build Dev launcher');
  }

  async openRuntime(serial: string, address: URL, verifiedPath: string, current = () => true, sent?: (deviceTime: number | null) => void): Promise<void> {
    if (address.origin !== HEADSET_RUNTIME_ORIGIN || address.username || address.password || address.searchParams.get('app-headset-entry') !== 'runtime'
      || !/^[a-f0-9-]{36}$/.test(address.searchParams.get('app-immersive-run') ?? '')) throw new HeadsetError('Invalid XR Build Dev launch address');
    if (await this.runtimePackage(serial) !== verifiedPath) throw new HeadsetError('The installed XR Build Dev changed; try again');
    if (!current()) throw new HeadsetError('Headset Run stopped');
    // Use the device's clock so a previous crash (including one before a panel restart) cannot trigger a retry.
    const clock = sent && await this.run(['-s', serial, 'shell', 'date', '+%s.%N'], { timeoutMs: 350 }).catch(() => null);
    const stamp = clock?.code === 0 ? withoutDaemonNotices(clock.stdout) : '';
    if (!current()) throw new HeadsetError('Headset Run stopped');
    sent?.(/^\d{10}\.\d{3,9}$/.test(stamp) ? Number(stamp) : null);
    const result = await this.run(['-s', serial, 'shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW',
      '-n', `${HEADSET_RUNTIME_ID}/${HEADSET_RUNTIME_ID}.LauncherActivity`, '-d', shellQuote(address.href)], { timeoutMs: 6_000 });
    if (result.code !== 0 || !/^Status:\s*ok\s*$/im.test(result.stdout) || /^(?:Error|Exception|Status:\s*timeout)/mi.test(result.stdout + '\n' + result.stderr))
      throw new HeadsetError('Android did not open XR Build Dev');
  }

  async runtimeLaunchCrashed(serial: string, since: number, signal: AbortSignal, stillWaitingForPage: () => boolean): Promise<boolean> {
    const started = performance.now();
    try {
      for (const probeAt of [1_450, 2_100]) {
        await wait(Math.max(0, probeAt - (performance.now() - started)), undefined, { signal });
        if (signal.aborted || !stillWaitingForPage()) return false;
        // Bounded, read-only crash-buffer excerpts. Never retain or log the Android output.
        const reply = await this.run(['-s', serial, 'logcat', '-b', 'crash', '-v', 'epoch', '-t', '96', '-s', 'AndroidRuntime:E'], { timeoutMs: 400 });
        if (signal.aborted || !stillWaitingForPage()) return false;
        if (reply.code === 0 && isHeadsetLaunchCrash(reply.stdout, since)) return true;
      }
    } catch { /* Missing or unrecognised diagnostics are not evidence of death. */ }
    return false;
  }

  async holdsRuntimeReverse(serial: string, pcPort: number, timeoutMs = 850): Promise<boolean> {
    const result = await this.run(['-s', serial, 'reverse', '--list'], { timeoutMs });
    const tuple = `tcp:${HEADSET_RUNTIME_PORT} tcp:${pcPort}`;
    return result.code === 0 && result.stdout.trim().split(/\r?\n/).some(line => line.trim().split(/\s+/).slice(-2).join(' ') === tuple);
  }

  async reverseRuntime(serial: string, pcPort: number, timeoutMs = 2_500): Promise<(deadline?: number) => Promise<void>> {
    const device = `tcp:${HEADSET_RUNTIME_PORT}`, pc = `tcp:${pcPort}`;
    if (!Number.isInteger(pcPort) || pcPort < 1024 || pcPort > 65535) throw new HeadsetError('Invalid XR Build Dev listener');
    const reply = await this.run(['-s', serial, 'reverse', '--no-rebind', device, pc], { timeoutMs });
    if (reply.code !== 0) throw new HeadsetError('XR Build Dev port is already in use or the Quest disconnected');
    return async (deadline = Date.now() + 2_500) => {
      const remaining = () => Math.max(50, deadline - Date.now());
      if (await this.holdsRuntimeReverse(serial, pcPort, remaining()))
        await this.run(['-s', serial, 'reverse', '--remove', device], { timeoutMs: remaining() });
    };
  }

  /** Preference order is product policy, not a saved app setting. Check only the chosen Quest. */
  async selectLaunch(serial: string, timeoutMs?: number): Promise<HeadsetLaunch> {
    for (const lane of HEADSET_LAUNCHES) {
      const result = await this.run(['-s', serial, 'shell', 'pm', 'path', lane.packageId], { timeoutMs });
      const output = withoutDaemonNotices(result.stdout), diagnostics = withoutDaemonNotices(result.stderr);
      if (result.code === 0 && /^package:\/[^\r\n]+/m.test(output)) return lane;
      if (absentPackage(result, output, diagnostics)) continue;
      throw linkLost(result) ? new HeadsetUnreachable(serial) : new HeadsetError(`Could not check for ${lane.label} on the selected headset`);
    }
    throw new HeadsetError(HEADSET_BROWSER_UNAVAILABLE);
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

  /** After Play, tidy built-in new tabs only while DevTools can still see this exact Run page. */
  async closeEmptyCompanions(serial: string, address: URL, lane: HeadsetLaunch, deadline: number, signal?: AbortSignal): Promise<void> {
    await this.withBrowserTabs(serial, address, lane, deadline, async tabs => {
      await this.sweepNewTabs(tabs, address.href);
      return 'closed';
    }, signal);
  }

  /** A VIEW does not grant Android task ownership. Close our exact page and only known browser new tabs. */
  async closeOwnedPage(serial: string, address: URL, lane: HeadsetLaunch, deadline: number): Promise<HeadsetTabClose> {
    return this.withBrowserTabs(serial, address, lane, deadline, async tabs => {
      const matching = async () => (await tabs.list()).filter(page => page.url === address.href);
      const found = await matching();
      if (!found.length) return 'absent';
      if (found.length !== 1) return 'ambiguous';
      const { id } = found[0];
      // A person may have closed or navigated this tab since the inventory arrived. Confirm the same target immediately before close.
      const checked = await matching();
      if (checked.length !== 1 || checked[0].id !== id) return checked.length ? 'ambiguous' : 'absent';
      const closed = await tabs.close(id);
      if (closed === 'unavailable') return closed;
      // Chrome may acknowledge before the target disappears. Keep Stopping while it is still our page.
      while (tabs.remaining()) {
        if (!(await matching()).some(target => target.id === id)) {
          // Closing a last tab can reveal a built-in new tab. Never stop the process in place of exact tab cleanup.
          if (lane.entry === 'manual') await this.sweepNewTabs(tabs).catch(() => {});
          return closed;
        }
        await sleep(Math.min(75, tabs.remaining()));
      }
      return 'unavailable';
    });
  }

  private async sweepNewTabs(tabs: BrowserTabs, ownerUrl?: string): Promise<void> {
    const considered = new Set<string>();
    let settleChecks = 3;
    const ownsPage = (pages: BrowserPage[]) => !ownerUrl || pages.filter(page => page.url === ownerUrl).length === 1;
    while (tabs.remaining() && considered.size < 4) {
      const first = await tabs.list();
      if (!ownsPage(first)) return;
      const empty = first.find(page => BROWSER_NEW_TABS.has(page.url) && !considered.has(page.id));
      if (!empty) {
        // Allow a short window for Android to reveal a new tab, without chasing replacements indefinitely.
        if (settleChecks-- <= 0 || tabs.remaining() <= 125) return;
        await sleep(125);
        continue;
      }
      considered.add(empty.id);
      const fresh = await tabs.list();
      if (!ownsPage(fresh)) return;
      if (!fresh.some(page => page.id === empty.id && page.url === empty.url)) continue;
      if (await tabs.close(empty.id) === 'unavailable') return;
    }
  }

  private async withBrowserTabs(serial: string, address: URL, lane: HeadsetLaunch, deadline: number,
    use: (tabs: BrowserTabs) => Promise<HeadsetTabClose>, signal?: AbortSignal): Promise<HeadsetTabClose> {
    const remaining = () => signal?.aborted ? 0 : Math.max(0, deadline - Date.now() - 250); // reserve time to remove our forward
    if (!remaining() || (!HEADSET_LAUNCHES.includes(lane) && lane !== XR_BUILD_DEV) || !address.searchParams.get('app-immersive-run')) return 'unavailable';
    let port: number | null = null;
    try {
      const forward = await this.run(['-s', serial, 'forward', '--no-rebind', 'tcp:0', lane.debugSocket], { timeoutMs: remaining() });
      const assigned = forward.stdout.trim();
      if (forward.code !== 0 || !/^\d{1,5}$/.test(assigned) || Number(assigned) < 1 || Number(assigned) > 65535) return 'unavailable';
      port = Number(assigned);
      const get = (route: string) => {
        const ms = remaining();
        if (!ms) throw new Error('Headset tab lookup expired');
        const timeout = AbortSignal.timeout(ms);
        return fetch(`http://127.0.0.1:${port}${route}`, { redirect: 'error', credentials: 'omit', cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      };
      return await use({ remaining,
        async list() {
          const reply = await get('/json/list');
          if (!reply.ok) throw new Error('Headset tab lookup unavailable');
          const targets: unknown = await reply.json();
          if (!Array.isArray(targets)) throw new AmbiguousBrowserInventory();
          const ids = new Set<string>(), pages: BrowserPage[] = [];
          // Never attach to a page, inspect a title, or expose the inventory in a message or log.
          for (const target of targets) {
            if (target?.type !== 'page') continue;
            const { id, url } = target;
            if (typeof id !== 'string' || !TARGET_ID.test(id) || ids.has(id) || typeof url !== 'string') throw new AmbiguousBrowserInventory();
            ids.add(id); pages.push({ id, url });
          }
          return pages;
        },
        async close(id) {
          const closed = await get(`/json/close/${id}`);
          void closed.body?.cancel().catch(() => {});
          return closed.status === 404 ? 'absent' : closed.ok ? 'closed' : 'unavailable';
        },
      });
    } catch (error) { return error instanceof AmbiguousBrowserInventory ? 'ambiguous' : 'unavailable'; }
    finally {
      if (port !== null) await this.run(['-s', serial, 'forward', '--remove', `tcp:${port}`], { timeoutMs: Math.max(100, deadline - Date.now()) }).catch(() => undefined);
    }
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
