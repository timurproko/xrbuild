// A stand-in for Meta's capture service on a Quest, answering the adb calls the video probe makes. No real headset is used:
// it follows a virtual clock, so a recording's wait passes in no time.
import { writeFileSync } from 'node:fs';
import type { AdbResult, AdbRun } from '../../src/headset-adb.ts';
import { VIDEO_FOLDER } from '../../src/headset-video-probe.ts';

/** The bytes a stand-in clip holds: dummy media, or a real clip a test brings. */
export const dummyClip = () => Buffer.from('stand-in clip, not a video');

export class StandInCapture {
  installed = true;
  /** Start actions the shell refuses, such as `start-foreground-service`. */
  refuse = new Set<string>();
  /** The service accepts a start and records nothing. */
  silent = false;
  stopRefused = false;
  /** The service answers Stop with an error and records on until something else ends it. */
  stopErrors = false;
  /** The next size read fails, as a dropped link would. */
  statFailsNext = false;
  /** The start is accepted and the recording begins, but the reply never arrives: adb timed out. */
  startTimesOut = false;
  /** The Nth folder listing (1 is the first) fails, as a dropped link would. */
  listFailsAt: number | null = null;
  private listings = 0;
  /** A second capture's file appears beside the clip once recording starts. */
  startAddsFile = false;
  pullFails = false;
  /** The pull exits 0 but leaves nothing on disk. */
  pullWritesNothing = false;
  /** The file stops growing while the recorder still reads 1, as if the recording were someone else's. */
  frozen = false;
  /** The file keeps growing, so it never looks finished. */
  growing = false;
  clip: Buffer = dummyClip();
  /** The package that has the wearer's focus. */
  focus = 'com.oculus.vrshell';
  /** A file another capture adds while a pull runs. */
  pullAdds: string | null = null;
  /** The recorder's state cannot be read, or reads as this text instead of 0 or 1. */
  unreadable = false;
  propertyText: string | null = null;
  model = 'Meta Quest 3';
  recording = false;
  readonly files = new Map<string, Buffer>();
  readonly calls: string[][] = [];
  now = 0;
  private index = 0;

  readonly serial = '192.168.1.42:5555';
  readonly clock = () => this.now;
  readonly sleep = async (ms: number) => { this.now += ms; };

  private begin() { this.recording = true; this.files.set(`Video-2027-01-02-${String(++this.index).padStart(2, '0')}.mp4`, this.clip); }

  run: AdbRun = async args => {
    this.calls.push(args);
    const ok = (stdout = ''): AdbResult => ({ code: 0, stdout, stderr: '' }), fail = (stderr: string): AdbResult => ({ code: 1, stdout: '', stderr });
    const rest = [...args];
    if (rest[0] !== '-s') return ok();
    rest.shift(); const serial = rest.shift();
    if (serial !== this.serial) return fail(`error: device '${serial}' not found`);
    const [verb, ...tail] = rest;
    if (verb === 'pull') {
      const name = tail[0].replace(`${VIDEO_FOLDER}/`, ''), file = this.files.get(name);
      if (this.pullAdds) this.files.set(this.pullAdds, dummyClip());
      if (!file || this.pullFails) return fail('adb: error: failed to copy');
      if (!this.pullWritesNothing) writeFileSync(tail[1], file);
      return ok('1 file pulled');
    }
    if (verb !== 'shell') return fail('unexpected');
    const [program, ...flags] = tail;
    if (program === 'pm') return this.installed ? ok('package:/system/priv-app/MetaCam/MetaCam.apk\r\n') : fail('');
    if (program === 'getprop' && flags[0] === 'ro.product.model') return ok(`${this.model}\r\n`);
    if (program === 'getprop' && flags[0] === 'ro.build.display.id') return ok('TQ3A.230901.001\r\n');
    if (program === 'getprop') return this.unreadable ? fail('getprop failed') : ok(`${this.propertyText ?? (this.recording ? 1 : 0)}\r\n`);
    if (program === 'ls') return this.listFailsAt === ++this.listings ? fail('ls: transport error') : ok([...this.files.keys()].join('\r\n') + '\r\n');
    if (program === 'stat') {
      const name = flags.at(-1)!.replaceAll("'", '').replace(`${VIDEO_FOLDER}/`, ''), file = this.files.get(name);
      if (!file) return fail('stat: No such file');
      if (this.statFailsNext) { this.statFailsNext = false; return fail('stat: transport error'); }
      if (this.growing || this.recording && !this.frozen) this.files.set(name, Buffer.concat([file, Buffer.alloc(16)]));
      return ok(`${this.files.get(name)!.length}\r\n`);
    }
    if (program === 'dumpsys') return ok(`mCurrentFocus=Window{1a2b u0 ${this.focus}/com.example.Main}\r\n`);
    if (program === 'am') {
      if (flags.includes('START_INTERNAL_CAPTURE_TO_DISK')) {
        if (this.refuse.has(flags[0])) return ok('Error: app is in background uid null\r\n');
        if (!this.silent && !this.recording) this.begin();
        if (this.startAddsFile) this.files.set('Video-other-capture.mp4', dummyClip());
        if (this.startTimesOut) return { code: -1, stdout: '', stderr: '', transportFailure: 'timeout' };
        return ok('Starting service: Intent { act=START_INTERNAL_CAPTURE_TO_DISK }\r\n');
      }
      if (flags.includes('STOP_INTERNAL_CAPTURE_TO_DISK')) { if (this.stopErrors) return ok('Error: Permission Denial: startService requires a permission\r\n'); if (!this.stopRefused) this.recording = false; return ok('Starting service: Intent { act=STOP_INTERNAL_CAPTURE_TO_DISK }\r\n'); }
    }
    return fail(`unknown command ${rest.join(' ')}`);
  };
}
