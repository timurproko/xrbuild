import { createHash } from 'node:crypto';

const pick = (value: unknown, words: readonly string[]) => typeof value === 'string' && words.includes(value) ? value : null;
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
const count = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : null;
const object = (value: unknown): Record<string,unknown> => value && typeof value === 'object' ? value as Record<string,unknown> : {};
const identity = (value: unknown) => typeof value === 'string' && value.length ? createHash('sha256').update(value).digest('hex').slice(0,24) : null;

/** Project runtime evidence into the shareable vocabulary. Neither raw leases nor preset names leave this PC. */
export function shareReading(row: Record<string, unknown>) {
  const diag = typeof row.diagnostic === 'string' ? /^diagnostic:(\d{1,12}):([atx]{4}):(off|simple|realistic):(off|loaded|failed|pending|none):([01]):(-1|\d{1,8})$/.exec(row.diagnostic) : null;
  const states: Record<string,string> = {a:'active',t:'tracked-only',x:'absent'};
  const byKind = (i: number) => diag ? {left:states[diag[2][i]],right:states[diag[2][i+1]]} : null;
  const render = (value: unknown) => {
    if (!value) return null;
    const r = object(value); return {width:count(r.width),height:count(r.height),scale:number(r.framebufferScale),antialias:typeof r.contextAntialias === 'boolean' ? r.contextAntialias : null,foveation:number(r.foveation)};
  };
  return { lane:pick(row.lane,['XR Build Dev','Meta Browser']), mode:pick(row.mode,['vr','mr']), document:identity(row.document),
    controllerModels:pick(row.controllerModels,['realistic','simple','off']), preset:identity(row.preset), style:pick(row.style,['Meta OS','Skeleton','Off']),
    label:pick(row.label,['Hands only','Realistic: aim','Simple ray: aim','Off: aim','Before pickup','After pickup','Initial draw','Reload','Open','Relaunch','Rendering','Mode','Package verified','Activity resumed','Serving after ten minutes','Offline activity resumed','Installed host','Camera recording','Benchmark replay','Wake on Play']),
    ...(row.label === 'Wake on Play' ? { wake: { asleep:row.asleep === true,woke:row.woke === true,handedBack:row.handedBack === true,page:pick(row.page,['XR Build Dev','Meta Browser']),entry:pick(row.entry,['manual','automatic']),drew:row.drew === true,lease:typeof row.lease === 'boolean' ? row.lease : null,wearer:typeof row.wearer === 'boolean' ? row.wearer : null } } : {}),
    recordingFiles:count(row.files),recordingBytes:count(row.bytes),engine:pick(row.engine,['cuda','tensorrt']),benchmark:pick(row.command,['turn','fresh','sweep']),pageFps:number(row.pageRate),trackingHz:number(row.trackingRate),
    hands:count(row.hands),controllers:count(row.controllers),trackedControllers:count(row.tracked),
    diagnostic:diag ? {frame:Number(diag[1]),hands:byKind(0),controllers:byKind(2),effectiveControllerModels:diag[3],modelLoad:diag[4],hit:diag[5]==='1',dotToAimMm:diag[6]==='-1'?null:Number(diag[6])} : null,
    renderBefore:render(row.before),renderAfter:Array.isArray(row.after) ? row.after.map(render) : null, installedBuild:typeof row.executableSha256==='string' && /^[a-f0-9]{64}$/.test(row.executableSha256) ? row.executableSha256 : null,
    samples:count(row.samples), trackingSamples:count(row.trackingSamples), handSamples:count(row.handSamples) };
}

/** Event categories are finite: exception text and generated paths stay in the private journal. */
export function stageOf(instruction: string) {
  if (/transfer|installing the owned/i.test(instruction)) return 'install';
  if (/verifying the installed/i.test(instruction)) return 'verify-package';
  if (/building the embedded/i.test(instruction)) return 'build-package';
  if (/enter in meta browser/i.test(instruction)) return 'manual-enter';
  if (/fresh immersive|immersive draw/i.test(instruction)) return 'immersive-frame';
  if (/record|capture/i.test(instruction)) return 'capture';
  if (/replay/i.test(instruction)) return 'replay';
  if (/unplug/i.test(instruction)) return 'disconnect-cable';
  if (/clos|restor|clean/i.test(instruction)) return 'cleanup';
  if (/open|launch|starting/i.test(instruction)) return 'launch';
  if (/result/i.test(instruction)) return 'results';
  return 'prepare';
}
