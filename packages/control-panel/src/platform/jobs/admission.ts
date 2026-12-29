export type ActivityKind =
  | 'savingHands'
  | 'preparingNativeRun'
  | 'preparingPreview'
  | 'changingPlugins'
  | 'maintainingCache'
  | 'restartPending'
  | 'pluginConsumers'
  | 'settingsWrites';

export class ActivityRegistry {
  private readonly holds = new Map<ActivityKind, Set<symbol>>();

  hold(kind: ActivityKind): () => void {
    const token = Symbol(kind);
    const active = this.holds.get(kind) ?? new Set<symbol>();
    active.add(token);
    this.holds.set(kind, active);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      active.delete(token);
      if (!active.size) this.holds.delete(kind);
    };
  }

  busy(kinds: readonly ActivityKind[]): boolean {
    return kinds.some(kind => (this.holds.get(kind)?.size ?? 0) > 0);
  }

  count(kind: ActivityKind): number {
    return this.holds.get(kind)?.size ?? 0;
  }
}

export interface ProjectAdmissionJob {
  kind: string;
  projectId: string | null;
  title: string;
  state: string;
}

export interface ProjectAdmissionPort {
  active(): ProjectAdmissionJob[];
  runnerProjectId(): string | null;
}

export function projectAdmissionRefusal(id: string, port: ProjectAdmissionPort): string | null {
  if (port.active().some(job => job.kind === 'update')) return 'wait for the update to finish before changing projects';
  if (port.runnerProjectId() === id) return `${id} is running: stop it first`;
  const busy = port.active().find(job => job.projectId === id);
  return busy ? `${busy.title} is ${busy.state} for this project` : null;
}
