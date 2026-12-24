/** Preset and optional mesh diagnostics; mesh delivery is not evidence that the tracker is running. */
export function handPresetReadiness(snapshot) {
  const selected = snapshot?.choice?.selected;
  if (snapshot?.problem) return { label: 'Needs attention', tone: 'err', tip: snapshot.problem };
  if (!selected || snapshot.choice.enabled === false) return { label: 'Ready', tone: 'neutral', tip: 'Hand tracking is ready for this preset' };
  const plugin = snapshot.plugins?.find(p => p.owner === selected.owner && p.id === selected.id);
  if (plugin?.setup && (plugin.needsSetup || plugin.setupNeeded)) return { label: 'Prerequisite', tone: 'busy', tip: `Install ${plugin.label}'s prerequisites on the Hands page (Mesh tab)` };
  if (!plugin?.available) return { label: 'Unavailable', tone: 'err', tip: `${plugin?.label ?? selected.id} is not installed or enabled` };
  const delivery = snapshot.delivery;
  if (delivery && delivery.owner === selected.owner && delivery.id === selected.id && delivery.phase !== 'Stopped') {
    if (delivery.phase === 'Failed') return { label: 'Failed', tone: 'err', tip: delivery.reason || `${plugin.label} could not be applied` };
    if (delivery.phase === 'Preparing') {
      const percent = Number.isFinite(delivery.progress) && delivery.progress >= 0 && delivery.progress <= 1 ? ` ${Math.round(delivery.progress * 100)}%` : '';
      return { label: `Preparing${percent}`, tone: 'busy', tip: `${plugin.label} is preparing` };
    }
    if (!(delivery.phase === 'Ready' && Number.isSafeInteger(delivery.appliedGeneration) && delivery.requestedGeneration > 0 && delivery.appliedGeneration === delivery.requestedGeneration)) {
      return { label: 'Starting', tone: 'busy', tip: `${plugin.label} is starting` };
    }
  } else if (snapshot.running) return { label: 'Starting', tone: 'busy', tip: `${plugin.label} is starting` };
  return { label: 'Ready', tone: 'neutral', tip: `${plugin.label} is ready for this preset` };
}

/** Current tracker evidence replaces Ready; existing preset and mesh diagnostics take precedence. */
export function handPresetBadge(readiness, run, projectId, presetId) {
  if (readiness?.label !== 'Ready' || !run || run.phase === 'idle' || run.projectId !== projectId || run.handPresetId !== presetId) return readiness;
  const { handState, handsHz, handText } = run.status ?? {};
  // The host can still deliver frames after Stop was requested; the app phase alone does not describe the tracker.
  if (handState === 'running' && Number.isFinite(handsHz) && handsHz > 0) return { label: 'Running', tone: 'ok', tip: 'Hand tracking is running for this app' };
  if (handState === 'starting' || handState === 'running') return { label: 'Starting', tone: 'busy', tip: handText || 'Waiting for hand tracker frames' };
  if (handState === 'needs-setup') return { label: 'Prerequisite', tone: 'busy', tip: 'The hand tracker needs setup' };
  if (handState === 'device-missing') return { label: 'Unavailable', tone: 'err', tip: 'The hand tracker device is missing' };
  if (handState === 'failed') return { label: 'Failed', tone: 'err', tip: 'Hand tracking failed' };
  return readiness;
}
