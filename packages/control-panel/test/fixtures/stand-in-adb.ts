// A stand-in for the pinned adb that answers like a Meta Quest 3: the subset of adb the headset run uses, with the same
// output formats, the Quest's own state (Wi-Fi address, reverse ports, Quest Browser) and every call recorded.
import { spawn, type ChildProcess } from 'node:child_process';
import type { AdbResult, AdbRun } from '../../src/headset-adb.ts';

export interface StandInQuest {
  /** USB serial; null while no cable is plugged in. */
  cable: string | null;
  /** `device`, `unauthorized` or `offline` as adb lists the links. */
  state: string;
  model: string;
  wifiIp: string;
  /** Whether `adb tcpip` was run, so the Quest listens on its Wi-Fi port. */
  listening: boolean;
  /** Whether the launch link opens Quest Browser (false: a firmware without the shell receiver). */
  shellLink: boolean;
}

export class StandInAdb {
  quest: StandInQuest = { cable: '2G0YC1ZF8K03EY', state: 'device', model: 'Quest_3', wifiIp: '192.168.1.42', listening: false, shellLink: true };
  /** The Wi-Fi link adb holds: its serial, or null. */
  wifiLink: string | null = null;
  readonly reversed = new Set<number>();
  browser: { url: string; xr: boolean } | null = null;
  runtimeVersion: string | null = null;
  runtimeInstallVersion = '1.0.0';
  readonly calls: string[][] = [];

  run: AdbRun = async args => { this.calls.push(args); return this.answer(args); };
  hold = (_serial: string): ChildProcess => spawn(process.execPath, ['-e', 'setInterval(()=>{},1e6)'], { stdio: 'ignore', windowsHide: true });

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
      const port = Number(/tcp:(\d+)/.exec(tail.join(' '))?.[1]);
      if (tail[0] === '--remove') this.reversed.delete(port); else this.reversed.add(port);
      return ok(tail[0] === '--remove' ? '' : `${port}\r\n`);
    }
    if (verb === 'shell') {
      const [program, ...flags] = tail;
      if (program === 'dumpsys' && flags[0] === 'package') return ok(this.runtimeVersion
        ? `Packages:\r\n  Package [${flags[1]}] (fd32ab):\r\n    versionCode=10000 minSdk=26 targetSdk=34\r\n    versionName=${this.runtimeVersion}\r\n`
        : `Unable to find package: ${flags[1]}\r\n`);
      if (program === 'ip') return ok(`4: wlan0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500\r\n    inet ${this.quest.wifiIp}/24 brd 192.168.1.255 scope global wlan0\r\n`);
      if (program === 'am' && flags[0] === 'broadcast') {
        const uri = flags[flags.indexOf('uri') + 1] ?? '';
        if (this.quest.shellLink) this.browser = { url: decodeURIComponent(/uri=(.*?)'?$/.exec(uri)![1]), xr: true };
        return ok('Broadcasting: Intent { act=com.oculus.vrshell.intent.action.LAUNCH dat=apk://com.oculus.browser }\r\nBroadcast completed: result=0\r\n');
      }
      if (program === 'am' && flags[0] === 'start') { this.browser = { url: (flags[flags.indexOf('-d') + 1] ?? '').replace(/^'|'$/g, ''), xr: false }; return ok('Starting: Intent { act=android.intent.action.VIEW }\r\n'); }
      if (program === 'am' && flags[0] === 'force-stop') { this.browser = null; return ok(); }
      if (program === 'pidof') return ok(this.browser ? '4242\r\n' : '');
    }
    return fail(`adb: unknown command ${rest.join(' ')}`);
  }
}
