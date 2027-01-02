export type Tone = 'ok' | 'busy' | 'err' | 'neutral';
export interface Readiness { label: string; tone: Tone; tip: string }
export interface PresetKey { owner: string; id: string }
export interface PresetPlugin extends PresetKey { label: string; available: boolean; setup?: unknown; needsSetup?: boolean; setupNeeded?: boolean }
export interface PresetDelivery extends PresetKey {
  phase: string;
  progress?: number;
  reason?: string;
  appliedGeneration?: number;
  requestedGeneration?: number;
}
export interface PresetSnapshot {
  choice?: { selected?: PresetKey | null; enabled?: boolean };
  problem?: string;
  plugins?: PresetPlugin[];
  delivery?: PresetDelivery | null;
  running?: boolean;
}
export interface PresetRun {
  phase: string;
  projectId: string;
  handPresetId: string;
  status?: { handState?: string; handsHz?: number; handText?: string };
}

/** Preset and optional mesh diagnostics; mesh delivery is not evidence that the tracker is running. */
export function handPresetReadiness(snapshot: PresetSnapshot | null | undefined): Readiness {
  const selected = snapshot?.choice?.selected;
  if (snapshot?.problem) return { label: 'Needs attention', tone: 'err', tip: snapshot.problem };
  if (!snapshot || !selected || snapshot.choice?.enabled === false) return { label: 'Ready', tone: 'neutral', tip: 'Hand tracking is ready for this preset' };
  const plugin = snapshot.plugins?.find(p => p.owner === selected.owner && p.id === selected.id);
  if (plugin?.setup && (plugin.needsSetup || plugin.setupNeeded)) return { label: 'Prerequisite', tone: 'busy', tip: `Install ${plugin.label}'s prerequisites on the Hands page (Mesh tab)` };
  if (!plugin?.available) return { label: 'Unavailable', tone: 'err', tip: `${plugin?.label ?? selected.id} is not installed or enabled` };
  const delivery = snapshot.delivery;
  if (delivery && delivery.owner === selected.owner && delivery.id === selected.id && delivery.phase !== 'Stopped') {
    if (delivery.phase === 'Failed') return { label: 'Failed', tone: 'err', tip: delivery.reason || `${plugin.label} could not be applied` };
    if (delivery.phase === 'Preparing') {
      const percent = Number.isFinite(delivery.progress) && delivery.progress! >= 0 && delivery.progress! <= 1 ? ` ${Math.round(delivery.progress! * 100)}%` : '';
      return { label: `Preparing${percent}`, tone: 'busy', tip: `${plugin.label} is preparing` };
    }
    if (!(delivery.phase === 'Ready' && Number.isSafeInteger(delivery.appliedGeneration) && delivery.requestedGeneration! > 0 && delivery.appliedGeneration === delivery.requestedGeneration)) {
      return { label: 'Starting', tone: 'busy', tip: `${plugin.label} is starting` };
    }
  } else if (snapshot.running) return { label: 'Starting', tone: 'busy', tip: `${plugin.label} is starting` };
  return { label: 'Ready', tone: 'neutral', tip: `${plugin.label} is ready for this preset` };
}

/** Current tracker evidence replaces Ready; existing preset and mesh diagnostics take precedence. */
export function handPresetBadge(readiness: Readiness | null | undefined, run: PresetRun | null | undefined, projectId: string, presetId: string): Readiness | null | undefined {
  if (readiness?.label !== 'Ready' || !run || run.phase === 'idle' || run.projectId !== projectId || run.handPresetId !== presetId) return readiness;
  const { handState, handsHz, handText } = run.status ?? {};
  // The host can still deliver frames after Stop was requested; the app phase alone does not describe the tracker.
  if (handState === 'running' && Number.isFinite(handsHz) && handsHz! > 0) return { label: 'Running', tone: 'ok', tip: 'Hand tracking is running for this app' };
  if (handState === 'starting' || handState === 'running') return { label: 'Starting', tone: 'busy', tip: handText || 'Waiting for hand tracker frames' };
  if (handState === 'needs-setup') return { label: 'Prerequisite', tone: 'busy', tip: 'The hand tracker needs setup' };
  if (handState === 'device-missing') return { label: 'Unavailable', tone: 'err', tip: 'The hand tracker device is missing' };
  if (handState === 'failed') return { label: 'Failed', tone: 'err', tip: 'Hand tracking failed' };
  return readiness;
}

/**
 * A status read while plugins rebuild can miss the chosen mesh plugin only because it is being rebuilt: one that then reads
 * Unavailable or Prerequisite reads Refreshing instead, unless the status read before the rebuild (`settled`) said the same.
 */
export function rebuildReadiness(readiness: Readiness | null | undefined, settled: Readiness | null | undefined): Readiness | null | undefined {
  if (!readiness || !['Unavailable', 'Prerequisite'].includes(readiness.label) || settled?.label === readiness.label) return readiness;
  return { label: 'Refreshing', tone: 'neutral', tip: 'Plugins are rebuilding' };
}
