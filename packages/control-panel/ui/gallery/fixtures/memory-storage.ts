// Every fixture imports this first. Library frames share the panel's origin, so a fixture that chose a tab, collapsed a
// card or reset a tab order through localStorage would change the person's own panel. Here each frame gets a storage of
// its own that starts empty and lasts as long as the document, so a fixture also draws the same way for everyone.
// theme.js runs before any module and reads the real storage, so the frames keep the panel's theme.
const values = new Map<string, string>();
const storage: Storage = {
  get length() { return values.size; },
  key: (index: number) => [...values.keys()][index] ?? null,
  getItem: (key: string) => values.get(String(key)) ?? null,
  setItem: (key: string, value: string) => { values.set(String(key), String(value)); },
  removeItem: (key: string) => { values.delete(String(key)); },
  clear: () => values.clear(),
};
Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
