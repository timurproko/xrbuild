// A stand-in for Meta's capture service on a Quest, answering the adb calls the video probe makes. No real headset is used:
// it follows a virtual clock, so a three-minute cap passes in no time.
import { writeFileSync } from 'node:fs';
import type { AdbResult, AdbRun } from '../../src/headset-adb.ts';
import { VIDEO_FOLDER } from '../../src/headset-video-probe.ts';

const box = (type: string, ...parts: Buffer[]) => { const body = Buffer.concat(parts), head = Buffer.alloc(8); head.writeUInt32BE(8 + body.length, 0); head.write(type, 4, 'latin1'); return Buffer.concat([head, body]); };
const full = (type: string, version: number, ...parts: Buffer[]) => box(type, Buffer.from([version, 0, 0, 0]), ...parts);
const u32 = (...values: number[]) => { const out = Buffer.alloc(values.length * 4); values.forEach((value, i) => out.writeUInt32BE(value >>> 0, i * 4)); return out; };

export interface ClipSpec { width?: number; height?: number; fps?: number; seconds?: number; audio?: boolean; stereo?: number; noMoov?: boolean }
/** A small non-fragmented MP4 with its movie header at the end, as the headset writes one. */
export function mp4(spec: ClipSpec = {}): Buffer {
  const { width = 1920, height = 1080, fps = 30, seconds = 8, audio = false, stereo, noMoov = false } = spec;
  const frames = Math.round(fps * seconds), scale = 1000, mediaScale = fps * 1000;
  const track = (kind: 'vide' | 'soun', format: string, extra = Buffer.alloc(0)) => {
    const tkhd = full('tkhd', 0, u32(0, 0, kind === 'vide' ? 1 : 2, 0, seconds * scale), Buffer.alloc(8 + 8 + 36), u32(kind === 'vide' ? width << 16 : 0, kind === 'vide' ? height << 16 : 0));
    const mdhd = full('mdhd', 0, u32(0, 0, mediaScale, frames * 1000, 0));
    const hdlr = full('hdlr', 0, u32(0), Buffer.from(kind, 'latin1'), Buffer.alloc(13));
    const stsd = full('stsd', 0, u32(1), box(format, Buffer.alloc(78), extra)), stts = full('stts', 0, u32(1, frames, 1000));
    return box('trak', tkhd, box('mdia', mdhd, hdlr, box('minf', box('stbl', stsd, stts))));
  };
  const st3d = stereo === undefined ? Buffer.alloc(0) : full('st3d', 0, Buffer.from([stereo]));
  const moov = box('moov', full('mvhd', 0, u32(0, 0, scale, seconds * scale)), track('vide', 'avc1', st3d), ...(audio ? [track('soun', 'mp4a')] : []));
  return Buffer.concat([box('ftyp', Buffer.from('isom0000isom', 'latin1')), box('mdat', Buffer.alloc(1024, 7)), ...(noMoov ? [] : [moov])]);
}

export class StandInCapture {
  installed = true;
  /** Start actions the shell refuses, such as `start-foreground-service`. */
  refuse = new Set<string>();
  /** The service accepts a start and records nothing. */
  silent = false;
  capMs = Infinity;
  /** At its cap the service begins another clip by itself. */
  rollover = false;
  stopRefused = false;
  pullFails = false;
  /** The file keeps growing, so it never looks finished. */
  growing = false;
  clip: ClipSpec = {};
  /** The package that has the wearer's focus. */
  focus = 'com.oculus.vrshell';
  linkLost = false;
  /** The virtual time at which the link drops by itself, and a file another capture adds while a pull runs. */
  loseAtMs: number | null = null;
  pullAdds: string | null = null;
  /** The recorder's state cannot be read. */
  unreadable = false;
  model = 'Meta Quest 3';
  recording = false;
  readonly files = new Map<string, Buffer>();
  readonly calls: string[][] = [];
  now = 0;
  private startedAt = 0;
  private pendingBegin: number | null = null;
  private index = 0;

  readonly serial = '192.168.1.42:5555';
  readonly clock = () => this.now;
  readonly sleep = async (ms: number) => { this.now += ms; };

  private ended() {
    if (this.pendingBegin !== null && this.now >= this.pendingBegin) { this.pendingBegin = null; this.begin(); }
    if (!this.recording || this.now - this.startedAt < this.capMs) return;
    this.recording = false;
    // The next clip begins a moment after the cap ended the last.
    if (this.rollover) this.pendingBegin = this.now + 1500;
  }
  private begin() { this.recording = true; this.startedAt = this.now; this.files.set(`Video-2027-01-02-${String(++this.index).padStart(2, '0')}.mp4`, mp4(this.clip)); }

  run: AdbRun = async args => {
    this.calls.push(args);
    const ok = (stdout = ''): AdbResult => ({ code: 0, stdout, stderr: '' }), fail = (stderr: string): AdbResult => ({ code: 1, stdout: '', stderr });
    const rest = [...args];
    if (rest[0] !== '-s') return ok();
    rest.shift(); const serial = rest.shift();
    if (this.loseAtMs !== null && this.now >= this.loseAtMs) this.linkLost = true;
    if (this.linkLost) return fail('error: device offline');
    if (serial !== this.serial) return fail(`error: device '${serial}' not found`);
    const [verb, ...tail] = rest;
    this.ended();
    if (verb === 'pull') {
      const name = tail[0].replace(`${VIDEO_FOLDER}/`, ''), file = this.files.get(name);
      if (this.pullAdds) this.files.set(this.pullAdds, mp4({ seconds: 1 }));
      if (!file || this.pullFails) return fail('adb: error: failed to copy');
      writeFileSync(tail[1], file); return ok('1 file pulled');
    }
    if (verb !== 'shell') return fail('unexpected');
    const [program, ...flags] = tail;
    if (program === 'pm') return this.installed ? ok('package:/system/priv-app/MetaCam/MetaCam.apk\r\n') : fail('');
    if (program === 'getprop' && flags[0] === 'ro.product.model') return ok(`${this.model}\r\n`);
    if (program === 'getprop' && flags[0] === 'ro.build.display.id') return ok('TQ3A.230901.001\r\n');
    if (program === 'getprop') return this.unreadable ? fail('getprop failed') : ok(`${this.recording ? 1 : 0}\r\n`);
    if (program === 'ls') return ok([...this.files.keys()].join('\r\n') + '\r\n');
    if (program === 'stat') {
      const name = flags.at(-1)!.replaceAll("'", '').replace(`${VIDEO_FOLDER}/`, ''), file = this.files.get(name);
      if (!file) return fail('stat: No such file');
      if (this.growing) this.files.set(name, Buffer.concat([file, Buffer.alloc(16)]));
      return ok(`${this.files.get(name)!.length}\r\n`);
    }
    if (program === 'rm') { this.files.delete(flags[0].replaceAll("'", '').replace(`${VIDEO_FOLDER}/`, '')); return ok(); }
    if (program === 'dumpsys') return ok(`mCurrentFocus=Window{1a2b u0 ${this.focus}/com.example.Main}\r\n`);
    if (program === 'am') {
      if (flags.includes('START_INTERNAL_CAPTURE_TO_DISK')) {
        if (this.refuse.has(flags[0])) return ok('Error: app is in background uid null\r\n');
        if (!this.silent && !this.recording) this.begin();
        return ok('Starting service: Intent { act=START_INTERNAL_CAPTURE_TO_DISK }\r\n');
      }
      if (flags.includes('STOP_INTERNAL_CAPTURE_TO_DISK')) { if (!this.stopRefused) this.recording = false; return ok('Starting service: Intent { act=STOP_INTERNAL_CAPTURE_TO_DISK }\r\n'); }
    }
    return fail(`unknown command ${rest.join(' ')}`);
  };
}
