// The one Autoclose-on-finish choice of the panel's progress dialogs (Rebuild, Update and the build, publish and setup
// jobs). It used to be two settings, panel.rebuildAutoclose for the host dialog and panel.progressAutoclose for the
// Apps one; panel.progressAutoclose survives and the older value is carried over once.
export const PROGRESS_AUTOCLOSE_KEY = 'panel.progressAutoclose';
export const LEGACY_REBUILD_AUTOCLOSE_KEY = 'panel.rebuildAutoclose';

// Without storage the choice lasts for the page, shared by every dialog.
let unstored = false;

/** Whether Autoclose is on. A person who only ever set the old Rebuild choice keeps it: it moves to the surviving key and the old one is removed. */
export function readAutoclose(storage) {
  if (!storage) return unstored;
  try {
    let value = storage?.getItem(PROGRESS_AUTOCLOSE_KEY) ?? null;
    const legacy = storage?.getItem(LEGACY_REBUILD_AUTOCLOSE_KEY) ?? null;
    if (legacy !== null) {
      // A value under the surviving key is the person's later choice, so the legacy one never overrides it.
      if (value === null) { value = legacy; storage.setItem(PROGRESS_AUTOCLOSE_KEY, legacy); }
      storage.removeItem(LEGACY_REBUILD_AUTOCLOSE_KEY);
    }
    return value === '1';
  } catch { return false; }
}

// Every progress dialog lives for the whole page, so a choice made in one reaches the others through these listeners.
const listeners = new Set();
export function subscribeAutoclose(listener) { listeners.add(listener); return () => listeners.delete(listener); }

export function writeAutoclose(storage, checked) {
  if (!storage) unstored = checked;
  try { storage?.setItem(PROGRESS_AUTOCLOSE_KEY, checked ? '1' : '0'); } catch { /* Storage can be unavailable in a restricted tool page. */ }
  for (const listener of listeners) listener();
}
