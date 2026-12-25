/** The selected side-panel tab survives reloads and restarts in this browser only. */
export const HANDS_TAB_KEY = 'xrb.hands.tab';
// The Log tab moved to the console's Logs: a remembered 'log' is forgotten, so the page opens on its first tab.
export const rememberedTab = () => { try { const saved = localStorage.getItem(HANDS_TAB_KEY) ?? ''; if (saved === 'log') { localStorage.removeItem(HANDS_TAB_KEY); return ''; } return saved; } catch { return ''; } };
export const rememberTab = section => { try { localStorage.setItem(HANDS_TAB_KEY, section); } catch { /* Storage may be blocked; the tab still works. */ } };
