/** Explicit, bounded, drawing-only tracing. Never stores geometry, credentials or arbitrary error text. */
export interface MeshDiagnosticRow {
  event: 'render' | 'retire' | 'invalidate' | 'response' | 'visual' | 'draw';
  at: number; client: number; render?: number; id?: number; reason: string;
  sequence?: number; revision?: number; generation?: number; sourceSequence?: number;
  sourceAgeMs?: number; residualM?: number; coasting?: boolean; observed?: boolean;
  held?: boolean; output?: boolean;
}
let capacity = 0, cursor = 0, serial = 0;
let rows: MeshDiagnosticRow[] = [];
const contexts = new WeakMap<object, { client: number; render: number }>();
export const meshDiagnostics = {
  get enabled(): boolean { return capacity > 0; },
  start(limit = 20000): void {
    capacity = Math.min(100000, Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 20000)));
    rows = []; cursor = 0;
  },
  stop(): void { capacity = 0; },
  snapshot(): MeshDiagnosticRow[] { return [...rows.slice(cursor), ...rows.slice(0, cursor)].map(row => ({ ...row })); },
};
export function meshDiagnosticClient(): number { return ++serial; }
export function meshDiagnostic(row: MeshDiagnosticRow): void {
  if (!capacity) return;
  if (rows.length < capacity) rows.push(row);
  else { rows[cursor] = row; cursor = (cursor + 1) % capacity; }
}
export function tagMeshDiagnostic(surface: object, client: number, render: number): void {
  if (capacity) contexts.set(surface, { client, render });
}
export function meshVisualDiagnostic(surface: { id: number }, event: 'visual' | 'draw', reason: string): void {
  if (!capacity) return;
  const context = contexts.get(surface);
  if (context) meshDiagnostic({ ...context, event, reason, id: surface.id, at: performance.now(), output: true });
}
