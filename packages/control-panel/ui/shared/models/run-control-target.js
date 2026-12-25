// Neutral header identity, separate from publication/admission capabilities and display text.
const idle = Object.freeze({ id: null, generation: 0, active: false });
export const runControlTarget = host => host?.xrbRunTarget ?? idle;
export function setRunControlTarget(host, identity, active) {
  if (!host) return;
  const previous = runControlTarget(host), id = identity == null ? null : String(identity);
  active = !!active && id !== null;
  if (host.xrbRunTarget && previous.id === id && previous.active === active) return previous;
  const target = Object.freeze({ id, active, generation: previous.generation + 1 });
  host.xrbRunTarget = target;
  host.dataset.panelRunGeneration = String(target.generation);
  host.dispatchEvent(new host.ownerDocument.defaultView.CustomEvent('xrb-run-target-changed', { bubbles: true }));
  return target;
}
