import { createHash } from 'node:crypto';
import { LIVE_LABELS, LIVE_SAVED_FIELDS } from '@xr-build/pc-checks/engine';
import { diagnosticText } from './debug-test-diagnostics.ts';

const pick = (value: unknown, words: readonly string[]) => typeof value === 'string' && words.includes(value) ? value : null;
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
const count = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : null;
const object = (value: unknown): Record<string,unknown> => value && typeof value === 'object' ? value as Record<string,unknown> : {};
const flag = (value: unknown) => typeof value === 'boolean' ? value : null;
const colour = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null;
const identity = (value: unknown) => typeof value === 'string' && value.length ? createHash('sha256').update(value).digest('hex').slice(0,24) : null;

/** A live Pointer and Input change as requested: only the fields the run's temporary headset settings take. */
function liveChange(value: unknown) {
  const v = object(value), p = object(v.pointer);
  const fields = { controllerModels:pick(v.controllerModels,['realistic','simple','off']), handRay:flag(v.handRay), hands:flag(v.hands), controllers:flag(v.controllers),
    rayColor:colour(p.rayColor), rayDot:flag(p.rayDot), dotStyle:pick(p.dotStyle,['dot','ring','ring-dot']), dotScale:number(p.dotScale), dotColor:colour(p.dotColor) };
  return Object.fromEntries(Object.entries(fields).filter(([,field]) => field !== null));
}

/** The saved fields that differed after Stop, and whether the run's temporary settings were gone. */
function savedReadback(value: unknown) {
  const { changed, temporaryCleared } = object(value);
  return { changed:Array.isArray(changed) ? changed.filter((field: unknown) => typeof field === 'string' && LIVE_SAVED_FIELDS.includes(field)) as string[] : null, temporaryCleared:flag(temporaryCleared) };
}

/** A reason the Recorder or a lane gave, as a bounded sentence without paths, addresses or names. */
const reason = (value: unknown) => typeof value === 'string' && value.trim() ? diagnosticText(value.trim()).slice(0, 200) : null;
const HANDS_STEPS = ['Browser', 'Cable', 'Wi-Fi', 'Cable VR', 'Cable MR', 'Wi-Fi VR', 'Wi-Fi MR'];
/** A Recorder photo or Hands take: stored, opened again, its size or length, and why it is missing. */
function recorderReading(row: Record<string, unknown>) {
  const eyes = row.eyes === undefined ? undefined : object(row.eyes);
  return { step:pick(row.step, HANDS_STEPS), stored:row.stored === true, opened:row.opened === null ? null : row.opened === true, refused:row.refused === true, ending:pick(row.ending, ['stopped','run ended']),
    bytes:count(row.bytes), width:count(row.width), height:count(row.height), layout:pick(row.layout, ['single','sbs']), platform:pick(row.platform, ['browser','desktop','station','headset']),
    seconds:number(row.seconds) === null ? null : Math.round(Number(row.seconds) * 100) / 100, previewSamples:count(row.previewSamples), validJoints:count(row.validJoints),
    ...(eyes ? { eyes:{ width:count(eyes.width), height:count(eyes.height), differing:number(eyes.differing), transparentLeft:number(eyes.transparentLeft), transparentRight:number(eyes.transparentRight) } } : {}),
    reason:reason(row.reason) };
}

const INPUT_LABELS = ['Hands only','Realistic: aim','Simple ray: aim','Off: aim','Realistic: dot look','Simple ray: dot look','Off: dot look','Before pickup','After pickup'];
const SIDE_STATES = ['active','tracked-only','absent'], MODELS = ['off','simple','realistic'], LOADS = ['off','loaded','failed','pending','none'];
/**
 * What the page showed at any time while a question was open (pc-checks seenWhile), in the report's words; null for a
 * reading taken otherwise, as every reading was before the window.
 */
function questionWindow(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const w = object(value), sides = w.sides ? object(w.sides) : null;
  const side = (v: unknown) => v ? { left:pick(object(v).left, SIDE_STATES), right:pick(object(v).right, SIDE_STATES) } : null;
  const words = (v: unknown, allowed: readonly string[]) => Array.isArray(v) ? v.filter(word => pick(word, allowed)).slice(0, allowed.length) as string[] : [];
  const range = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(mm => count(mm) !== null) ? v as [number, number] : null;
  return { reads:count(w.reads), diagnostics:count(w.diagnostics),
    counts:Array.isArray(w.counts) ? w.counts.slice(0, 20).map(c => ({ hands:count(object(c).hands), controllers:count(object(c).controllers), trackedControllers:count(object(c).tracked) })) : [],
    sides:sides ? { hands:side(sides.hands), controllers:side(sides.controllers) } : null,
    effectiveControllerModels:words(w.models, MODELS), modelLoads:words(w.loads, LOADS), hit:flag(w.hit), dotToAimMm:range(w.dotToAimMm), dotToTipMm:range(w.dotToTipMm) };
}
/** The readings a step the person moved on from does not hold, so a report never reads it as a measured pass. */
function missingReadings(row: Record<string, unknown>, diag: unknown) {
  const missing: string[] = [];
  if (typeof row.document !== 'string' || !row.document) missing.push('immersive frame');
  if (row.label === 'Rendering' && !row.before) missing.push('active-layer readback');
  if (row.label === 'Output' && !row.mode) missing.push('mode reading');
  if (row.label === 'Live Output' && count(row.elapsedMs) === null) missing.push('live switch confirmation');
  if (INPUT_LABELS.includes(row.label as string)) {
    if (count(row.hands) === null) missing.push('hands drawn');
    if (count(row.controllers) === null) missing.push('active controllers');
    if (count(row.tracked) === null) missing.push('controllers only tracked');
    if (!diag) missing.push('input diagnostic');
  }
  return missing;
}

/** Project runtime evidence into the shareable vocabulary. Neither raw leases nor preset names leave this PC. */
export function shareReading(row: Record<string, unknown>) {
  const diag = typeof row.diagnostic === 'string' ? /^diagnostic:(\d{1,12}):([atx]{4}):(off|simple|realistic):(off|loaded|failed|pending|none):([01]):(-1|\d{1,8})(?::(-1|\d{1,8}))?$/.exec(row.diagnostic) : null;
  const states: Record<string,string> = {a:'active',t:'tracked-only',x:'absent'};
  const verdict = object(row.verdict), verdictState = pick(verdict.state, ['confirmed','wrong','unconfirmed']);
  const byKind = (i: number) => diag ? {left:states[diag[2][i]],right:states[diag[2][i+1]]} : null;
  const render = (value: unknown) => {
    if (!value) return null;
    // `antialias` is the WebGL context's; `layerAntialias` is whether the session's layer multisamples, the only proof an
    // Anti-aliasing change while running reached the layer. It stays null from a runtime that does not read it.
    const r = object(value); return {width:count(r.width),height:count(r.height),scale:number(r.framebufferScale),antialias:typeof r.contextAntialias === 'boolean' ? r.contextAntialias : null,foveation:number(r.foveation),
      layer:pick(r.layer,['projection','base']),layerAntialias:flag(r.layerAntialias),
      ignoreDepthValues:flag(r.ignoreDepthValues),multisampledRenderToTexture:flag(r.multisampledRenderToTexture),drawPath:pick(r.drawPath,['direct','direct-multisampled','copy'])};
  };
  return { lane:pick(row.lane,['XR Build Dev','Meta Browser']), mode:pick(row.mode,['vr','mr']), document:identity(row.document),
    controllerModels:pick(row.controllerModels,['realistic','simple','off']), preset:identity(row.preset),
    label:pick(row.label,[...INPUT_LABELS,'Initial draw','Reload','Open','Relaunch','Rendering','Output','Live Output','Package verified','Activity resumed','Serving after ten minutes','Offline activity resumed','Installed host','Camera recording','Benchmark replay','Wake on Play','Quest connection','Photo','Hands recording','Hands lane','Hand timeline',...LIVE_LABELS]),
    ...(row.label === 'Photo' || row.label === 'Hands recording' ? { recorder:recorderReading(row) } : {}),
    ...(row.label === 'Hands lane' ? { handsLane:{ step:pick(row.step, HANDS_STEPS), drawn:row.drawn === true, reason:reason(row.reason) } } : {}),
    // Older checks reported a Hand timeline as stored only once it had opened, so a reading without `opened` opened.
    ...(row.label === 'Hand timeline' ? { timeline:{ stored:row.stored === true, opened:row.stored === true && row.opened !== false, reason:reason(row.reason) } } : {}),
    ...(row.label === 'Wake on Play' ? { wake: { asleep:row.asleep === true,woke:row.woke === true,handedBack:row.handedBack === true,page:pick(row.page,['XR Build Dev','Meta Browser']),entry:pick(row.entry,['manual','automatic']),drew:row.drew === true,lease:typeof row.lease === 'boolean' ? row.lease : null,wearer:typeof row.wearer === 'boolean' ? row.wearer : null } } : {}),
    ...(row.label === 'Quest connection' ? { connection: { step:pick(row.step,['cable','wifi','recovery']),reads:count(row.reads),disconnected:count(row.disconnected),drops:count(row.drops),failed:count(row.failed),
      asleepWorn:count(row.asleepWorn),asleepAwake:count(row.asleepAwake),asleepDark:count(row.asleepDark),darkReads:count(row.darkReads),playPlugged:flag(row.playPlugged),appDrewAfterOff:flag(row.appDrewAfterOff),enterNeeded:flag(row.enterNeeded),playUnplugged:flag(row.playUnplugged),replugged:flag(row.replugged),
      waited:flag(row.waited),asleep:flag(row.asleep),woke:flag(row.woke),opened:flag(row.opened),wearer:flag(row.wearer),tcpip:flag(row.tcpip),miss:pick(row.miss,['panel','debugging','adb','windows','unknown']),
      connectedBy:pick(row.connectedBy,['fresh read','polling']),recovered:pick(row.recovered,['press','after press']),playAfter:flag(row.playAfter),stopped:row.stopped === true } } : {}),
    link:pick(row.link,['cable','wifi']),server:pick(row.server,['dev','built']),skipped:row.skipped === true,
    modeAvailable:flag(row.modeAvailable),modeSwitchMs:count(row.elapsedMs),
    ...(row.live ? { live:liveChange(row.live) } : {}),
    ...(verdictState ? { verdict:{ state:verdictState, answer:pick(verdict.answer, ['Yes','No']), expectedSeen:flag(verdict.expectedSeen) } } : {}),
    ...(row.saved ? { saved:savedReadback(row.saved) } : {}),
    recordingFiles:count(row.files),recordingBytes:count(row.bytes),engine:pick(row.engine,['cuda','tensorrt']),benchmark:pick(row.command,['turn','fresh','sweep']),pageFps:number(row.pageRate),trackingHz:number(row.trackingRate),
    hands:count(row.hands),controllers:count(row.controllers),trackedControllers:count(row.tracked),
    diagnostic:diag ? {frame:Number(diag[1]),hands:byKind(0),controllers:byKind(2),effectiveControllerModels:diag[3],modelLoad:diag[4],hit:diag[5]==='1',dotToAimMm:diag[6]==='-1'?null:Number(diag[6]),dotToTipMm:diag[7]===undefined||diag[7]==='-1'?null:Number(diag[7])} : null,
    window:questionWindow(row.window),
    renderBefore:render(row.before),renderAfter:Array.isArray(row.after) ? row.after.map(render) : null,
    gpuTraces:Array.isArray(row.gpu) ? row.gpu.map(gpuTrace) : null, installedBuild:typeof row.executableSha256==='string' && /^[a-f0-9]{64}$/.test(row.executableSha256) ? row.executableSha256 : null,
    movedOn:row.movedOn === true, missing:row.movedOn === true ? missingReadings(row,diag) : [],
    samples:count(row.samples), trackingSamples:count(row.trackingSamples), handSamples:count(row.handSamples) };
}

/** One Meta GPU profiler trace of a Foveation step, as the numbers the report keeps; null when the profiler gave no eye surface. */
function gpuTrace(value: unknown) {
  const t = object(value), s = object(t.surface);
  if (!t.surface) return null;
  return { step:typeof t.step === 'string' ? diagnosticText(t.step).slice(0, 60) : null, width:count(s.width), height:count(s.height), msaa:count(s.msaa), bins:count(s.bins), ms:number(s.ms),
    stages:Array.isArray(s.stages) ? s.stages.slice(0, 12).map(stage => ({ name:typeof object(stage).name === 'string' ? diagnosticText(String(object(stage).name)).slice(0, 40) : null, ms:number(object(stage).ms) })) : null,
    foveatedBins:count(t.foveatedBins), tracedBins:count(t.tracedBins) };
}

/** A result the run never got: a photo or take not stored, a lane that drew nothing, a missing timeline export. */
export function missingResult(evidence: ReturnType<typeof shareReading>) {
  // A source that refused Hands said why: that is its result, not a missing one.
  return !!evidence.recorder && !evidence.recorder.refused && (!evidence.recorder.stored || evidence.recorder.opened === null)
    || evidence.handsLane?.drawn === false || evidence.timeline?.stored === false;
}

/**
 * A result the check made and found broken, as the sentence the failed run gives: a photo or take the Recorder stored, or a
 * hand timeline the panel made ready, that did not open again. A missing result leaves the run incomplete; a broken one is
 * the product failing what it was asked.
 */
export function brokenResult(evidence: ReturnType<typeof shareReading>) {
  if (evidence.timeline?.stored && !evidence.timeline.opened) return 'Hand timeline did not open again.';
  const recorder = evidence.recorder;
  if (!recorder?.stored || recorder.opened !== false) return null;
  return `${recorder.step ? `${recorder.step}: ` : ''}${evidence.label === 'Photo' ? 'Photo' : 'Hands take'} did not open again.`;
}

/** Event categories are finite: exception text and generated paths stay in the private journal. */
export function stageOf(instruction: string) {
  if (/transfer|installing the owned/i.test(instruction)) return 'install';
  if (/verifying the installed/i.test(instruction)) return 'verify-package';
  if (/building the embedded/i.test(instruction)) return 'build-package';
  if (/enter in meta browser/i.test(instruction)) return 'manual-enter';
  if (/(?:^|\s)put on the headset(?: so it can track you)?$|first frame/i.test(instruction)) return 'immersive-frame';
  if (/fresh immersive|immersive draw/i.test(instruction)) return 'immersive-frame';
  if (/record|capture|measuring/i.test(instruction)) return 'capture';
  if (/replay/i.test(instruction)) return 'replay';
  if (/unplug/i.test(instruction)) return 'disconnect-cable';
  if (/clos|restor|clean|stopping/i.test(instruction)) return 'cleanup';
  if (/open|launch|starting/i.test(instruction)) return 'launch';
  if (/result/i.test(instruction)) return 'results';
  return 'prepare';
}
