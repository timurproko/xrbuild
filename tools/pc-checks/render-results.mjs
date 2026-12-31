// Result lines for the headset Render variants and Mode tests, and the helpers that read a Render variant (docs/pc-checks.md).
export const renderPatch = change => typeof change === 'number' ? { foveation: change } : change;
const ANTIALIAS_WORDS = { auto: 'Auto', on: 'On', off: 'Off' };
export const liveRenderLabel = patch => Object.entries(patch).map(([key, value]) => key === 'foveation' ? `Foveation to ${value}`
  : key === 'antialias' ? `Anti-aliasing to ${ANTIALIAS_WORDS[value] ?? value}` : `Render scale to ${Math.round(value * 100)}%`).join(' and ');
// The page reports a choice only with a layer drawn for it; Foveation can still differ from the choice on that layer.
export const renderChosen = (reading, patch) => !!reading && Object.entries(patch).every(([key, value]) => reading.chosen?.[key] === value);
export const renderDrawn = (reading, patch) => ('foveation' in patch ? !reading.foveationSupported || reading.foveation === patch.foveation : true)
  && (!('renderScale' in patch) || reading.framebufferScale === patch.renderScale);

export function renderResults(variants) {
  const read = (r, expected) => {
    if (!r?.layer) return 'the page sent no active-layer readback for this step';
    const result = `context antialias ${r.contextAntialias ? 'on' : 'off'}, ${r.layer} layer ${r.width}x${r.height}, fixedFoveation ${r.foveation ?? 'not readable'}`;
    const status = !r.foveationSupported ? ' (unsupported on this layer)'
      : expected !== undefined && r.foveation !== expected ? ` (does not match requested ${expected})` : '';
    const layerAntialias = typeof r.layerAntialias === 'boolean' ? `, layer antialias ${r.layerAntialias ? 'on' : 'off'}` : '';
    return `${result}${status}, scale ${r.framebufferScale}${layerAntialias}`;
  };
  const lines = ['Headset Render variants (active-layer readback after an XR frame):'];
  for (const v of variants) {
    if (v.movedOn) lines.push(`  ${v.name}: moved on by the person, so this is not a measured result. Readbacks missing: ${v.before ? `${v.after.filter(r => !r).length} of ${v.after.length} live changes` : 'the startup readback and every live change'}.`);
    lines.push(`  ${v.name}: ${read(v.before, v.render.foveation)}`);
    // A layer made again for Anti-aliasing or Render scale keeps the Foveation the run started with.
    v.live?.forEach((change, i) => lines.push(`    after ${liveRenderLabel(renderPatch(change)).replaceAll(' to ', ' ')} while running: ${read(v.after[i], typeof change === 'number' ? change : v.before?.foveation ?? undefined)}`));
  }
  const auto = variants.find(v => Object.keys(v.render).length === 0)?.before, off = variants.find(v => v.render.antialias === 'off')?.before;
  lines.push('');
  if (!auto) lines.push('Auto gave no readback, so nothing can be said about the jagged edges.');
  else if (auto.contextAntialias) lines.push(`Auto already creates the context with anti-aliasing${off && !off.contextAntialias ? ' and Off turns it off' : ''}: the jagged edges are not from the Auto choice. Compare the Foveation and Render scale lines above.`);
  else lines.push('Auto creates the context without anti-aliasing in this headset: that is a cause of jagged edges. On should fix it.');
  const layered = variants.find(v => v.live?.some(change => typeof change !== 'number'));
  if (layered) lines.push(liveLayerVerdict(layered));
  return lines;
}

/** Whether each Anti-aliasing and Render scale change while running reached the session's layer, and Foveation stayed. */
function liveLayerVerdict(v) {
  const steps = v.live.map((change, i) => ({ patch: renderPatch(change), reading: v.after[i], previous: i ? v.after[i - 1] : v.before }));
  const scales = steps.filter(s => 'renderScale' in s.patch), aas = steps.filter(s => 'antialias' in s.patch);
  const resized = scales.filter(s => s.reading?.layer && s.previous?.layer && s.reading.framebufferScale === s.patch.renderScale
    && (s.reading.width !== s.previous.width || s.reading.height !== s.previous.height)).length;
  const sampled = aas.filter(s => s.reading?.layer && s.reading.layerAntialias === (s.patch.antialias !== 'off')).length;
  const read = steps.map(s => s.reading).filter(r => r?.layer), held = v.before?.layer && read.length && read.every(r => r.foveation === v.before.foveation);
  return `${v.name}: Render scale gave the session a new layer size ${resized} of ${scales.length} times, Anti-aliasing reached the layer ${sampled} of ${aas.length} times, `
    + (held ? `Foveation stayed ${v.before.foveation}.` : v.before?.layer && read.length ? 'Foveation did not stay at its startup value.' : 'Foveation could not be compared.');
}

/** The Modes the mode check starts, each by itself. */
export const MODE_VARIANTS = [{ mode: 'vr', name: 'VR' }, { mode: 'mr', name: 'MR' }];

export function liveSwitchUnavailableReason(reason) {
  return ({ 'no-ar': 'Mixed reality is not available in this browser.', 'opt-out': 'This app does not allow passthrough background switching.', recovery: 'Output cannot be changed in this VR session. Stop and start again to use MR.' })[reason] ?? 'No reason was reported.';
}

/**
 * One line per Mode of what the run really used, then what the lane means. The panel reports a fallback only for MR, so an MR run
 * with no fallback was accepted as mixed reality and a VR run was always VR.
 */
export function modeResults(variants) {
  const lines = ['Headset Output (what the run used, not what was saved):'];
  for (const v of variants) {
    const r = v.reading;
    if (!r) { lines.push(`  ${v.name}: no reading`); continue; }
    if (r.movedOn) lines.push(`  ${v.name}: moved on by the person, so this is not a measured result.`);
    if (!r.lane) { lines.push(`  ${v.name} saved: no immersive frame was drawn before the person moved on`); continue; }
    const used = !r.drawn ? 'no immersive frame was drawn' : v.mode === 'vr' ? 'VR' : r.fellBack ? 'VR (MR was not available, the blue notice shows)' : 'MR';
    lines.push(`  ${v.name} saved: ${used}, started through ${r.lane}${r.stillRunning ? '' : ', but the run had ended when it was read'}`);
    if (r.switches?.length) for (const change of r.switches) lines.push(`    Live switch to ${change.mode.toUpperCase()}: confirmed in ${change.elapsedMs} ms`);
    else if (!r.movedOn) lines.push(`    Live switches not tested: ${r.unavailableReason ? liveSwitchUnavailableReason(r.unavailableReason) : r.fellBack ? 'MR fell back to VR.' : 'No confirmation.'}`);
  }
  const lanes = [...new Set(variants.map(v => v.reading?.lane).filter(Boolean))];
  lines.push('', lanes.length ? `Lane covered by this run: ${lanes.join(', ')}. Run the check again with XR Build Dev ${lanes[0] === 'XR Build Dev' ? 'removed (Remove under Headset in the panel)' : 'installed (Install under Headset in the panel)'} to cover the other lane.` : 'No lane was read.');
  return lines;
}
