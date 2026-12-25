// One on/off switch behaviour for every plugin toggle on the Plugins page. A click moves the switch to the requested side,
// locks it and shows the requested state at once; the switch unlocks only when the page confirms that state through
// sync(), or returns to the confirmed side when the request fails. A repaint in between can never move it back, so
// nothing flashes. The rule itself is shared/models/pending-state.js; this draws it on the checkbox.
import { pendingState } from '../../shared/models/pending-state.js';

/**
 * @param {HTMLInputElement} input checkbox with role="switch"
 * @param {{ commit: (next: boolean) => Promise<unknown>, label?: HTMLElement | null, labels?: [string, string],
 *   onPending?: (next: boolean | null) => void, onError?: (error: unknown) => void }} options
 */
export function pendingSwitch(input, { commit, label = null, labels = ['Off', 'On'], onPending = () => {}, onError = () => {} }) {
  const state = pendingState(input.checked);
  let lockedByOwner = input.disabled;
  const show = value => { input.checked = value; if (label) label.textContent = labels[value ? 1 : 0]; };
  const lock = on => { input.disabled = on || lockedByOwner; input.toggleAttribute('aria-busy', on); input.closest('.xrb-switch')?.classList.toggle('is-pending', on); };
  input.addEventListener('change', async () => {
    if (!state.request(input.checked)) { show(state.pending); return; }
    show(state.pending); lock(true); onPending(state.pending);
    try { await commit(state.pending); }
    catch (error) {
      // Failed: back to the last confirmed side, unlocked, and the caller reports why.
      state.fail(); show(state.confirmed); lock(false); onPending(null); onError(error);
    }
  });
  return {
    get pending() { return state.pending; },
    get value() { return state.value; },
    /**
     * Applies the confirmed state from the page's data and the owner's own lock. A pending request stays shown and
     * locked until the confirmed state reaches it; then the switch unlocks.
     */
    sync(value, { disabled = false } = {}) {
      lockedByOwner = disabled;
      const next = state.sync(value);
      if (next.settled) onPending(null);
      show(next.value); lock(next.locked);
      return next.value;
    },
  };
}
