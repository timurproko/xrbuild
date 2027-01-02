// Result lines for the headset Render variants, and the helpers that read a Render variant (docs/pc-checks.md).
import { dialogSettings } from './dialog-copy.mjs';
import { foveationReached, gpuTraceLine } from './gpu-profiler.mjs';
export const renderPatch = change => typeof change === 'number' ? { foveation: change } : change;
const ANTIALIAS_WORDS = { auto: 'Auto', on: 'On', off: 'Off' };
export const liveRenderSettings = patch => Object.entries(patch).map(([key, value]) => key === 'foveation' ? ['Foveation', value]
  : key === 'antialias' ? ['Anti-aliasing', ANTIALIAS_WORDS[value] ?? value] : ['Render scale', `${Math.round(value * 100)}%`]);
export const liveRenderLabel = patch => liveRenderSettings(patch).map(([label, value]) => `${label} to ${value}`).join(' and ');
export const renderSetting = patch => dialogSettings(...liveRenderSettings(patch)) || 'Render: Defaults';
// The page reports a choice only with a layer drawn for it; Foveation can still differ from the choice on that layer.
export const renderChosen = (reading, patch) => !!reading && Object.entries(patch).every(([key, value]) => reading.chosen?.[key] === value);
export const renderDrawn = (reading, patch) => ('foveation' in patch ? !reading.foveationSupported || reading.foveation === patch.foveation : true)
  && (!('renderScale' in patch) || reading.framebufferScale === patch.renderScale);

/** Whether a readback's Foveation differs from the one asked for on a layer that supports it. */
const foveationMissed = (r, expected) => !!r?.layer && r.foveationSupported && expected !== undefined && r.foveation !== expected;
/** The Foveation each readback of a variant should show: the startup choice, then each live Foveation change or the startup value kept. */
const expectedFoveations = v => [v.render.foveation, ...(v.live ?? []).map(change => typeof change === 'number' ? change : v.before?.foveation ?? undefined)];
/** Whether Foveation held its startup value through the live changes that drew a layer; null when it cannot be compared. */
function foveationHeld(v) {
  const read = (v.after ?? []).filter(r => r?.layer);
  return v.before?.layer && read.length ? read.every(r => r.foveation === v.before.foveation) : null;
}

/** Each live change of a variant with the readback after it and the one before, which it is compared with. */
const liveSteps = v => (v.live ?? []).map((change, i) => ({ patch: renderPatch(change), reading: v.after?.[i], previous: i ? v.after[i - 1] : v.before }));
/** Whether a live Render scale change gave the session a layer of that scale and a new size. */
const resized = s => s.reading.framebufferScale === s.patch.renderScale && (s.reading.width !== s.previous.width || s.reading.height !== s.previous.height);
/** The live Anti-aliasing and Render scale changes both readbacks around them can judge. */
const judged = v => liveSteps(v).filter(s => typeof s.patch.foveation !== 'number' && s.reading?.layer && s.previous?.layer);
const changeWords = patch => liveRenderSettings(patch).map(([label, value]) => `${label} ${value}`).join(' and ');

/**
 * The Render variants check's own failures, for the run's outcome: a Foveation read back unlike the one asked for or not kept, and a
 * live Anti-aliasing or Render scale change that did not reach the session's layer.
 */
export function renderFaults(variants) {
  return variants.flatMap(v => {
    const expected = expectedFoveations(v);
    const missed = [v.before, ...(v.after ?? [])].flatMap((r, i) => foveationMissed(r, expected[i]) ? [`${v.name}: Foveation ${r.foveation ?? 'not readable'}, not ${expected[i]}.`] : []);
    const layered = v.live?.some(change => typeof change !== 'number');
    const unreached = judged(v).filter(s => 'renderScale' in s.patch ? !resized(s) : typeof s.reading.layerAntialias === 'boolean' && s.reading.layerAntialias !== (s.patch.antialias !== 'off'))
      .map(s => `${v.name}: ${changeWords(s.patch)} did not reach the layer.`);
    // Each live change that kept the same wrong Foveation reads the same miss; it is one fault.
    return [...(missed.length || !layered || foveationHeld(v) !== false ? [...new Set(missed)] : [`${v.name}: Foveation did not stay at ${v.before.foveation}.`]), ...unreached];
  });
}

/** The lane's traces at its first two Foveation values (0, then 1), or null where a step gave none. */
const laneTraces = v => [v.gpu?.[0] ?? null, v.gpu?.[1] ?? null];

/** Why a live Anti-aliasing change is no reading of the layer: a runtime that does not read the layer's multisampling. */
export const renderGaps = variants => variants.flatMap(v => [
  ...judged(v).filter(s => 'antialias' in s.patch && typeof s.reading.layerAntialias !== 'boolean').map(s => `${v.name}: ${changeWords(s.patch)} not read on the layer.`),
  // A Foveation lane the profiler gave no trace for is not judged, so the run reads incomplete, never done.
  ...(v.lane && !v.movedOn && foveationReached(v.lane, ...laneTraces(v)).reached === null ? [`${v.lane}: Foveation not judged, no GPU trace.`] : []),
]);

const DRAW_PATHS = { direct: 'straight into the layer', 'direct-multisampled': 'straight into the layer, multisampled', copy: 'into three.js\'s own 4-sample buffer, then copied into the layer' };

/** The Foveation values a variant is traced at, in order: the startup one, then each live change. */
const foveationSteps = v => [v.render.foveation, ...(v.live ?? []).map(c => renderPatch(c).foveation)].filter(n => typeof n === 'number');

export function renderResults(variants) {
  const read = (r, expected) => {
    if (!r?.layer) return 'the page sent no active-layer readback for this step';
    const result = `context antialias ${r.contextAntialias ? 'on' : 'off'}, ${r.layer} layer ${r.width}x${r.height}, fixedFoveation ${r.foveation ?? 'not readable'}`;
    const status = !r.foveationSupported ? ' (unsupported on this layer)'
      : foveationMissed(r, expected) ? ` (does not match requested ${expected})` : '';
    const layerAntialias = typeof r.layerAntialias === 'boolean' ? `, layer antialias ${r.layerAntialias ? 'on' : 'off'}` : '';
    const path = r.drawPath ? `, drawing ${DRAW_PATHS[r.drawPath]}` : '';
    const depth = typeof r.ignoreDepthValues === 'boolean' ? `, layer ${r.ignoreDepthValues ? 'ignores' : 'keeps'} depth` : '';
    const extension = typeof r.multisampledRenderToTexture === 'boolean' ? `, multisampled render-to-texture ${r.multisampledRenderToTexture ? 'available' : 'missing'}` : '';
    return `${result}${status}, scale ${r.framebufferScale}${layerAntialias}${depth}${extension}${path}`;
  };
  const lines = ['Headset Render variants (active-layer readback after an XR frame):'];
  for (const v of variants) {
    if (v.movedOn) lines.push(`  ${v.name}: moved on by the person, so this is not a measured result. Readbacks missing: ${v.before ? `${v.after.filter(r => !r).length} of ${v.after.length} live changes` : 'the startup readback and every live change'}.`);
    const expected = expectedFoveations(v);
    lines.push(`  ${v.name}: ${read(v.before, expected[0])}`);
    // A layer made again for Anti-aliasing or Render scale keeps the Foveation the run started with.
    v.live?.forEach((change, i) => lines.push(`    after ${liveRenderLabel(renderPatch(change)).replaceAll(' to ', ' ')} while running: ${read(v.after[i], expected[i + 1])}`));
    v.gpu?.forEach((trace, i) => lines.push(`    GPU profiler at Foveation ${foveationSteps(v)[i]}: ${gpuTraceLine(trace)}`));
    if (v.lane && v.gpu) lines.push(`  ${foveationReached(v.lane, ...laneTraces(v)).line}`);
  }
  // Only a variant that starts at the Render defaults can say what Auto does; every Foveation variant sets Foveation.
  const defaults = variants.find(v => Object.keys(v.render).length === 0), off = variants.find(v => v.render.antialias === 'off')?.before;
  if (defaults) {
    const auto = defaults.before;
    lines.push('', !auto ? 'Auto gave no readback, so nothing can be said about the jagged edges.'
      : auto.contextAntialias ? `Auto already creates the context with anti-aliasing${off && !off.contextAntialias ? ' and Off turns it off' : ''}: the jagged edges are not from the Auto choice. Compare the Foveation and Render scale lines above.`
        : 'Auto creates the context without anti-aliasing in this headset: that is a cause of jagged edges. On should fix it.');
  }
  const layered = variants.find(v => v.live?.some(change => typeof change !== 'number'));
  if (layered) lines.push(liveLayerVerdict(layered));
  return lines;
}

/** Whether each Anti-aliasing and Render scale change while running reached the session's layer, and Foveation stayed. */
function liveLayerVerdict(v) {
  const steps = liveSteps(v);
  const scales = steps.filter(s => 'renderScale' in s.patch), aas = steps.filter(s => 'antialias' in s.patch);
  const grown = scales.filter(s => s.reading?.layer && s.previous?.layer && resized(s)).length;
  const sampled = aas.filter(s => s.reading?.layer && s.reading.layerAntialias === (s.patch.antialias !== 'off')).length;
  const held = foveationHeld(v);
  return `${v.name}: Render scale gave the session a new layer size ${grown} of ${scales.length} times, Anti-aliasing reached the layer ${sampled} of ${aas.length} times, `
    + (held ? `Foveation stayed ${v.before.foveation}.` : held === false ? 'Foveation did not stay at its startup value.' : 'Foveation could not be compared.');
}

export function liveSwitchUnavailableReason(reason) {
  return ({ 'no-ar': 'Mixed reality is not available in this browser.', 'opt-out': 'This app does not allow passthrough background switching.', recovery: 'Output cannot be changed in this VR session. Stop and start again to use MR.' })[reason] ?? 'No reason was reported.';
}

