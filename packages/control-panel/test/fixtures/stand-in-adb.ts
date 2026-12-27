// A stand-in for the pinned adb that answers like a Meta Quest 3: the subset of adb the headset run uses, with the same
// output formats, the Quest's own state (Wi-Fi address, reverse ports, immersive activity) and every call recorded.
import { spawn, type ChildProcess } from 'node:child_process';
import type { AdbResult, AdbRun } from '../../src/headset-adb.ts';

// The public Headset integration's development runtime declaration, without downloading its APK.
export const QUEST_RUNTIME = {
  label: 'Immersive headset runtime', detail: 'Installs on the connected headset', version: '1.11.1',
  packageId: 'com.igalia.wolvic', activity: 'com.igalia.wolvic.VRBrowserActivity',
  launchOptions: { launch_immersive: true, hide_webxr_interstitial: true, hide_whats_new: true, launch_immersive_element_xpath: '//*[@data-app-immersive-entry]' },
  async withInstaller({ install }: { install(file: string): Promise<void> }) { await install('runtime.apk'); },
};

export interface StandInQuest {
  /** USB serial; null while no cable is plugged in. */
  cable: string | null;
  /** `device`, `unauthorized` or `offline` as adb lists the links. */
  state: string;
  model: string;
  wifiIp: string;
  /** Whether `adb tcpip` was run, so the Quest listens on its Wi-Fi port. */
  listening: boolean;
}

export class StandInAdb {
  quest: StandInQuest = { cable: '2G0YC1ZF8K03EY', state: 'device', model: 'Quest_3', wifiIp: '192.168.1.42', listening: false };
  /** The Wi-Fi link adb holds: its serial, or null. */
  wifiLink: string | null = null;
  readonly reversed = new Set<number>();
  readonly remapped = new Map<number, number>();
  activity: URL | null = null;
  rejectLaunch = false;
  metaInstalled = true;
  launchGate?: Promise<void>;
  holder?: ChildProcess;
  onLaunch?: (url: URL) => void;
  runtimeVersion: string | null = null;
  runtimeInstallVersion = QUEST_RUNTIME.version;
  runtimeInstalledAt: string | null = null;
  physicalSerial: string | null = null;
  readonly calls: string[][] = [];

  run: AdbRun = async args => {
    this.calls.push(args);
    const answer = this.answer(args);
    if (args.includes('android.intent.action.VIEW')) await this.launchGate;
    return answer;
  };
  hold = (_serial: string): ChildProcess => this.holder = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e6)'], { stdio: 'ignore', windowsHide: true });

  // adb lists product, model and device only for a device that allows USB debugging: it learns them from the device's
  // own reply, which an unauthorized or offline device does not send.
  private line(serial: string, usb: boolean) {
    const identity = this.quest.state === 'device' ? `product:eureka model:${this.quest.model} device:eureka ` : '';
    return `${serial.padEnd(22)}${this.quest.state} ${usb ? 'usb:1-1 ' : ''}${identity}transport_id:${usb ? 1 : 2}`;
  }
  private answer(args: string[]): AdbResult {
    const ok = (stdout = ''): AdbResult => ({ code: 0, stdout, stderr: '' }), fail = (stdout: string): AdbResult => ({ code: 1, stdout, stderr: '' });
    const rest = [...args], serial = rest[0] === '-s' ? (rest.shift(), rest.shift()) : undefined;
    const [verb, ...tail] = rest;
    if (serial && serial !== this.quest.cable && serial !== this.wifiLink) return fail(`error: device '${serial}' not found`);
    if (verb === 'devices') {
      const lines = ['List of devices attached'];
      if (this.quest.cable) lines.push(this.line(this.quest.cable, true));
      if (this.wifiLink) lines.push(this.line(this.wifiLink, false));
      return ok(lines.join('\r\n') + '\r\n\r\n');
    }
    if (verb === 'tcpip') { this.quest.listening = true; return ok(`restarting in TCP mode port: ${tail[0]}\r\n`); }
    if (verb === 'connect') {
      if (this.quest.listening && tail[0] === `${this.quest.wifiIp}:5555`) { this.wifiLink = tail[0]; return ok(`connected to ${tail[0]}\r\n`); }
      return fail(`cannot connect to ${tail[0]}: No connection could be made because the target machine actively refused it. (10061)\r\n`);
    }
    if (verb === 'install') {
      if (tail[0] !== '-R' || this.runtimeVersion) return fail('Failure [INSTALL_FAILED_ALREADY_EXISTS]');
      this.runtimeVersion = this.runtimeInstallVersion;
      return ok('Performing Streamed Install\r\nSuccess\r\n');
    }
    if (verb === 'reverse') {
      if (tail[0] === '--list') return ok([...this.reversed].map(port => `UsbFfs tcp:${port} tcp:${this.remapped.get(port) ?? port}\r\n`).join(''));
      const port = Number(/tcp:(\d+)/.exec(tail.join(' '))?.[1]);
      if (tail[0] === '--remove') this.reversed.delete(port);
      else if (tail[0] === '--no-rebind' && this.reversed.has(port)) return fail('adb: error: cannot rebind existing socket');
      else this.reversed.add(port);
      return ok(tail[0] === '--remove' ? '' : `${port}\r\n`);
    }
    if (verb === 'shell') {
      const [program, ...flags] = tail;
      if (program === 'dumpsys' && flags[0] === 'package') return ok(this.runtimeVersion
        ? `Packages:\r\n  Package [${flags[1]}] (fd32ab):\r\n    versionCode=10000 minSdk=26 targetSdk=34\r\n    versionName=${this.runtimeVersion}\r\n${this.runtimeInstalledAt ? `    firstInstallTime=${this.runtimeInstalledAt}\r\n` : ''}`
        : `Unable to find package: ${flags[1]}\r\n`);
      if (program === 'getprop' && flags[0] === 'ro.serialno') return ok(`${this.physicalSerial ?? this.quest.cable ?? ''}\r\n`);
      if (program === 'pm' && flags[0] === 'path' && flags[1] === 'com.oculus.browser') return this.metaInstalled ? ok('package:/system/app/Browser/Browser.apk\r\n') : fail('');
      if (program === 'ip') return ok(`4: wlan0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500\r\n    inet ${this.quest.wifiIp}/24 brd 192.168.1.255 scope global wlan0\r\n`);
      if (program === 'am' && flags[0] === 'start') {
        if (flags.includes('android.intent.action.MAIN')) return ok('Starting: Intent { act=android.intent.action.MAIN }\r\n');
        const meta = flags[flags.indexOf('-p') + 1] === 'com.oculus.browser';
        if (!flags.includes('-W') || (!meta && !flags.includes('launch_immersive')) || (meta && flags.some(flag => ['-n', '--ez', '--es'].includes(flag)))) return fail('Error: unexpected launch options');
        const address = (flags[flags.indexOf('-d') + 1] ?? '').replace(/^'|'$/g, '');
        if (this.rejectLaunch) return ok(`Starting: Intent { dat=${address} }\r\nStatus: timeout\r\n`);
        this.activity = new URL(address);
        this.onLaunch?.(this.activity);
        return ok(`Starting: Intent { dat=${address} }\r\nStatus: ok\r\nLaunchState: COLD\r\nWaitTime: 827\r\nComplete\r\n`);
      }
      if (program === 'am' && flags[0] === 'force-stop') { this.activity = null; return ok(); }
    }
    return fail(`adb: unknown command ${rest.join(' ')}`);
  }
}
