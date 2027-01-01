// Meta's ovrgpuprofiler over the cable, for the Headset Render variants check (docs/pc-checks.md row 14): whether the Quest's
// GPU drew coarser bins (Foveation) for the eye surface. The trace format is Meta's `-t -v` one:
//   Surface 1 | 1216x1344 | color 32bit, depth 24bit, stencil 0 bit, MSAA 4, Mode: 1 (HwBinning) | 60  128x224 bins ( 60  rendered) | 5.08 ms | 130 stages : Binning : 0.4 ms ...
//   Bin 0 | topLeft 0 x0 | 1x1 logical bins | Fov 8/8        (multiview: Fov L8/8 R8/8)
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

/** The Fov scale factors of one bin line: above 1 means the bin is drawn coarser than full resolution. */
const factors = text => [...text.matchAll(/(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)/g)].flatMap(m => [Number(m[1]), Number(m[2])]);

function parseSurface(line) {
  const size = /\|\s*(\d+)x(\d+)\s*\|/.exec(line);
  if (!size) return null;
  const msaa = /MSAA\s+(\d+)/.exec(line), bins = /\|\s*(\d+)\s+\d+x\d+\s+bins/.exec(line), ms = /\|\s*([\d.]+)\s*ms\s*\|/.exec(line);
  const after = /\bstages\b\s*:?(.*)$/.exec(line)?.[1] ?? '';
  const stages = [...after.matchAll(/([A-Za-z][A-Za-z ]*?)\s*:\s*([\d.]+)\s*ms/g)].map(m => ({ name: m[1].trim(), ms: Number(m[2]) }));
  return { width: Number(size[1]), height: Number(size[2]), msaa: msaa ? Number(msaa[1]) : null, bins: bins ? Number(bins[1]) : null, ms: ms ? Number(ms[1]) : null, stages, tracedBins: 0, foveatedBins: 0 };
}

/**
 * The eye surface of one `ovrgpuprofiler -t -v` trace: the surface with the most pixels (both eyes side by side), with the
 * bins listed under it and how many of them carry a Fov factor above 1. Null when the trace holds no surface.
 */
export function parseGpuTrace(text) {
  const surfaces = [];
  let current = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (/^\s*Surface\s+\d+/.test(line)) { current = parseSurface(line); if (current) surfaces.push(current); continue; }
    if (!current || !/^\s*Bin\s+\d+/.test(line)) continue;
    current.tracedBins++;
    const fov = /\bFov\b(.*)$/.exec(line);
    if (fov && factors(fov[1]).some(n => n > 1)) current.foveatedBins++;
  }
  const eye = surfaces.reduce((best, s) => !best || s.width * s.height > best.width * best.height ? s : best, null);
  if (!eye) return null;
  const { tracedBins, foveatedBins, ...surface } = eye;
  return { surface, tracedBins, foveatedBins };
}

/** One logged line for a trace: the eye surface's size, MSAA, bins, ms and stages, and how many bins carry a Fov factor above 1. */
export function gpuTraceLine(trace) {
  if (!trace) return 'no eye surface traced';
  const { surface: s } = trace;
  const stages = s.stages.length ? `, ${s.stages.map(stage => `${stage.name} ${stage.ms} ms`).join(', ')}` : '';
  return `eye surface ${s.width}x${s.height}, MSAA ${s.msaa ?? '-'}, ${s.bins ?? '-'} bins, ${s.ms ?? '-'} ms${stages}; ${trace.foveatedBins} of ${trace.tracedBins} bins with Fov above 1`;
}

/**
 * Whether Foveation reached the drawing, from the traces at Foveation 0 and 1 of one lane: coarser bins at 1 and none at 0.
 * Returns the lane's one concise line and the verdict (`true`, `false`, or null when a trace is missing).
 */
export function foveationReached(name, at0, at1) {
  const ms = trace => trace?.surface.ms == null ? 'not traced' : `${trace.surface.ms} ms`;
  const tail = `eye ${ms(at0)} at 0, ${ms(at1)} at 1`;
  if (!at0 || !at1) return { reached: null, line: `${name}: Foveation not judged, ${!at0 && !at1 ? 'no trace' : !at0 ? 'no trace at 0' : 'no trace at 1'}; ${tail}.` };
  const reached = at0.foveatedBins === 0 && at1.foveatedBins > 0;
  return { reached, line: `${name}: Foveation ${reached ? 'reached' : 'did not reach'} the drawing (${at1.foveatedBins} coarser bins at 1, ${at0.foveatedBins} at 0); ${tail}.` };
}

/**
 * The profiler on the one Quest over the cable. `trace()` answers the parsed eye surface or null; detailed mode is enabled
 * once, only when a trace found no surface, and `finish()` turns it off again if this run turned it on.
 */
export class GpuProfiler {
  constructor(adb, serial, { run = (args, timeout) => exec(adb, ['-s', serial, 'shell', ...args], { timeout, windowsHide: true, encoding: 'utf8', maxBuffer: 16 << 20 }).then(r => r.stdout) } = {}) {
    this.run = run; this.enabled = false; this.reason = null;
  }

  async trace() {
    for (let attempt = 0; attempt < 2; attempt++) {
      let text;
      try { text = await this.run(['ovrgpuprofiler', '-t', '-v'], 30000); }
      catch (error) { this.reason = `ovrgpuprofiler failed: ${String(error.message ?? error).split('\n')[0].slice(0, 120)}`; return null; }
      const trace = parseGpuTrace(text);
      if (trace) return trace;
      this.reason = 'the trace held no surface';
      if (this.enabled) return null;
      try { await this.run(['ovrgpuprofiler', '-e'], 15000); this.enabled = true; } catch { return null; }
    }
    return null;
  }

  async finish() {
    if (!this.enabled) return;
    this.enabled = false;
    try { await this.run(['ovrgpuprofiler', '-d'], 15000); } catch { /* the Quest may be gone; detailed mode resets with its restart */ }
  }
}

/** A profiler for the one Quest on the cable, or null (and why) when adb or exactly one USB Quest is missing. */
export async function openGpuProfiler(adb) {
  if (!adb) return { profiler: null, reason: 'no adb' };
  try {
    const { stdout } = await exec(adb, ['devices', '-l'], { timeout: 10000, windowsHide: true, encoding: 'utf8' });
    const usb = stdout.split(/\r?\n/).map(line => /^(\S+)\s+device\b/.exec(line.trim())).filter(m => m && !m[1].includes(':'));
    return usb.length === 1 ? { profiler: new GpuProfiler(adb, usb[0][1]) } : { profiler: null, reason: 'not exactly one USB device' };
  } catch { return { profiler: null, reason: 'adb did not answer' }; }
}
