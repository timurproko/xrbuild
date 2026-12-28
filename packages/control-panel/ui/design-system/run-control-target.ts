// Neutral header identity, separate from publication/admission capabilities and display text.
export interface RunControlTarget { id: string | null; generation: number; active: boolean }
export interface RunControlHost extends HTMLElement { xrbRunTarget?: RunControlTarget }

const idle: RunControlTarget = Object.freeze({ id: null, generation: 0, active: false });
export const runControlTarget = (host: RunControlHost | null | undefined): RunControlTarget => host?.xrbRunTarget ?? idle;

export function setRunControlTarget(host: RunControlHost | null | undefined, identity: unknown, active: boolean): RunControlTarget | undefined {
  if (!host) return;
  const previous = runControlTarget(host), id = identity == null ? null : String(identity);
  active = !!active && id !== null;
  if (host.xrbRunTarget && previous.id === id && previous.active === active) return previous;
  const target: RunControlTarget = Object.freeze({ id, active, generation: previous.generation + 1 });
  host.xrbRunTarget = target;
  host.dataset.panelRunGeneration = String(target.generation);
  host.dispatchEvent(new host.ownerDocument.defaultView!.CustomEvent('ds-run-target-changed', { bubbles: true }));
  return target;
}
