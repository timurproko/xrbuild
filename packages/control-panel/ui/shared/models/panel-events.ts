export interface PanelEventMap {
  activity: { source: string; level: string; text: string; at?: number };
  toast: { id?: string; title: string; message?: string; tone?: string; action?: unknown };
  'remote-update': { available: boolean; core: unknown; workspace: unknown };
  job: { id: number; instance?: string; kind: string; state: string; projectId: string | null; [key: string]: unknown };
  'projects-changed': { projectId?: string | null };
  'job-line': { id: number; instance?: string; text: string };
  'hands-in-use': { handsInUse: unknown[] };
  run: { phase: string; projectId?: string | null; projectName?: string; platform?: string };
  'update-activation': { jobId: number; message: string; notBefore: number };
  status: { runEpoch?: string };
  'run-log': string | null;
  'plugins-changed': { id?: string; reference?: string };
  'restart-transfer': { instanceId: string };
  'update-queued': { queued: boolean };
  'publication-status': { publisher: string; id: string };
  'rendering-baseline': { projectId: string; startedMs: number; baseline: unknown };
  'hands-changed': { revision?: number };
  'packages-changed': Record<string, never>;
  'run-settings-changed': { projectId?: string | null };
  'assets-changed': { paths: string[] };
  'debug-session': { [key: string]: unknown };
  'platform-slots-changed': unknown;
  project: unknown;
}
