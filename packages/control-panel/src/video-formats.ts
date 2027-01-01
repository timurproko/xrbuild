// The video formats a person can record, and which this PC's GPU can record: the display host opens each hardware encoder once
// (`--video-formats=probe`) and the answer is kept per GPU and driver.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export type VideoFormat = 'h264' | 'hevc' | 'av1';
export const DEFAULT_VIDEO_FORMAT: VideoFormat = 'h264';
export const VIDEO_FORMATS: ReadonlyArray<{ value: VideoFormat; label: string; detail: string }> = [
  { value: 'h264', label: 'MP4 · H.264', detail: 'Plays everywhere' },
  { value: 'hevc', label: 'MP4 · HEVC', detail: 'About 35% smaller' },
  { value: 'av1', label: 'MP4 · AV1', detail: 'About 45% smaller' },
];
export const isVideoFormat = (value: unknown): value is VideoFormat => VIDEO_FORMATS.some(format => format.value === value);

const BITS_PER_PIXEL: Record<VideoFormat, number> = { h264: 0.15, hevc: 0.10, av1: 0.08 };
/** Bits per second the host records a frame size at: 30 fps, held between 2 and 40 Mb/s. Native `bitrateFor` states the same rule. */
export const bitrateFor = (width: number, height: number, format: VideoFormat): number => Math.trunc(Math.min(40e6, Math.max(2e6, width * height * 30 * BITS_PER_PIXEL[format])));

/** What the host answers about the rendering GPU: its name and driver, and the formats its hardware encoders open. */
export interface FormatProbe { gpu: string; driver: number; vendor: number; device: number; revision: number; library: string; formats: VideoFormat[]; encoders: Partial<Record<VideoFormat, string>>; reason: string }

/** What a kept answer is for: the adapter's identity and driver, and the encoder libraries it was probed with. */
const sameMachine = (a: FormatProbe, b: FormatProbe) => a.gpu === b.gpu && a.driver === b.driver && a.vendor === b.vendor && a.device === b.device && a.revision === b.revision && a.library === b.library;

const INTEL_VENDOR = 0x8086;
export const INTEL_REASON = 'Intel Quick Sync recording is not available in this release.';

export interface FormatPorts {
  /** The display host program, or why there is none. */
  host(): Promise<{ exe: string } | { problem: string }>;
  /** Runs the host's `--video-formats` query and returns its answer. */
  query(exe: string, mode: 'key' | 'probe'): Promise<FormatProbe>;
  /** Where the answer is kept between runs. */
  cacheFile: string;
}

export function queryHost(exe: string, mode: 'key' | 'probe'): Promise<FormatProbe> {
  return new Promise((resolve, reject) => {
    execFile(exe, [`--video-formats=${mode}`], { windowsHide: true, timeout: 60_000, maxBuffer: 1 << 20 }, (error, stdout) => {
      const line = stdout.split(/\r?\n/).find(row => row.startsWith('@video-formats '));
      if (!line) { reject(new Error(error ? error.message : 'The display host gave no answer')); return; }
      try { resolve(JSON.parse(line.slice('@video-formats '.length)) as FormatProbe); } catch (parseError) { reject(parseError as Error); }
    });
  });
}

export class VideoFormats {
  private readonly ports: FormatPorts;
  constructor(ports: FormatPorts) { this.ports = ports; }

  /** The formats this PC's GPU records, probing only when the GPU or its driver is not the one the kept answer is for. */
  async offered(): Promise<FormatProbe> {
    const host = await this.ports.host();
    if ('problem' in host) throw new Error(host.problem);
    const key = await this.ports.query(host.exe, 'key');
    // Missing libraries are read fresh every time: a kept answer never speaks for a PC whose encoder files are gone.
    if (key.reason) return key;
    // A kept offer never restores Intel: its Quick Sync frame format is unverified, so the host records no format there.
    if (key.vendor === INTEL_VENDOR) return { ...key, formats: [], encoders: {}, reason: INTEL_REASON };
    const kept = await this.read();
    if (kept && sameMachine(kept, key)) return kept;
    const probe = await this.ports.query(host.exe, 'probe');
    if (!probe.reason) await this.write(probe);
    return probe;
  }

  private async read(): Promise<FormatProbe | null> {
    try {
      const probe = JSON.parse(await fs.readFile(this.ports.cacheFile, 'utf8')) as FormatProbe;
      return typeof probe.gpu === 'string' && typeof probe.driver === 'number' && typeof probe.library === 'string' && Array.isArray(probe.formats) && probe.formats.every(isVideoFormat) ? probe : null;
    } catch { return null; }
  }

  private async write(probe: FormatProbe): Promise<void> {
    await fs.mkdir(path.dirname(this.ports.cacheFile), { recursive: true });
    const temporary = `${this.ports.cacheFile}.${randomUUID()}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(probe), { flag: 'wx' });
    await fs.rename(temporary, this.ports.cacheFile).finally(() => fs.rm(temporary, { force: true }));
  }

  /** The `choice` options of the Video format setting: only formats a hardware encoder opened, each with what it offers. */
  async choices(): Promise<{ options: Array<{ value: string; label: string; detail: string }>; problem?: string }> {
    let probe: FormatProbe;
    try { probe = await this.offered(); } catch (error) { return { options: [], problem: (error as Error).message }; }
    if (probe.reason) return { options: [], problem: probe.reason };
    const options = VIDEO_FORMATS.filter(format => probe.formats.includes(format.value)).map(({ value, label, detail }) => ({ value, label, detail }));
    return options.length ? { options } : { options, problem: 'No hardware encoder on this PC records video.' };
  }
}
