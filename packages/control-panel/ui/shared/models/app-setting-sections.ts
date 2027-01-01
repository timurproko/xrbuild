// The APPLICATION card's tabs for an app's own settings, declared in app.json as `appSettingSections`: each section has a
// label and the IDs of the settings it holds; settings no section names stay in General, the first tab. A section marked
// `subtab: true` is a small tab inside that first tab instead, after General. The panel alone reads the field: an app's
// runtime takes `appSettings` (and refuses fields it does not know on a setting), so sections live beside the settings,
// never on them. The panel server validates the field (src/projects.ts); the panel UI groups.

export interface AppSettingSection { label: string; settings: string[]; subtab?: true }
export interface AppSettingSectionError { field: string; message: string }
export interface AppSettingTab<S> {
  key: string;
  title: string;
  settings: S[];
  /** The first tab's small tabs where a section is marked `subtab`: General, then each such section; `settings` is empty then. */
  subtabs?: AppSettingTab<S>[];
}

export const MAX_APP_SETTING_SECTIONS = 8;
const MAX_LABEL = 32;

const plainLabel = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_LABEL && !!v.trim() && !/[\x00-\x1f\x7f]/.test(v);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * What is wrong with an app's `appSettingSections`, each problem naming its field. `settingIds` are the IDs its valid
 * `appSettings` declare.
 */
export function appSettingSectionErrors(value: unknown, settingIds: readonly string[]): AppSettingSectionError[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_APP_SETTING_SECTIONS) {
    return [{ field: 'appSettingSections', message: `Declare at most ${MAX_APP_SETTING_SECTIONS} app setting sections in an array` }];
  }
  const errors: AppSettingSectionError[] = [], labels = new Set<string>(), placed = new Set<string>(), declared = new Set(settingIds);
  value.forEach((section: unknown, i: number) => {
    const field = `appSettingSections.${i}`;
    const error = (key: string, message: string) => errors.push({ field: key ? `${field}.${key}` : field, message });
    if (!object(section)) { error('', 'Section must be an object'); return; }
    for (const key of Object.keys(section)) if (!['label', 'settings', 'subtab'].includes(key)) error(key, 'Use only label, settings and subtab in a section');
    if (section.subtab !== undefined && section.subtab !== true) error('subtab', 'Set subtab to true, or leave it out');
    if (!plainLabel(section.label)) error('label', `Use a plain-text label of 1 to ${MAX_LABEL} characters`);
    else {
      const name = section.label.trim().toLowerCase();
      if (name === 'general') error('label', 'General holds the settings no section names: use another label');
      else if (labels.has(name)) error('label', 'Use a label no other section has');
      labels.add(name);
    }
    if (!Array.isArray(section.settings) || !section.settings.length) { error('settings', 'List the IDs of one or more app settings'); return; }
    section.settings.forEach((id: unknown, j: number) => {
      if (typeof id !== 'string' || !declared.has(id)) error(`settings.${j}`, 'Name an app setting this app declares');
      else if (placed.has(id)) error(`settings.${j}`, 'Put each app setting in one section only');
      else placed.add(id);
    });
  });
  return errors;
}

const slug = (label: string) => label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';

/**
 * The app's own settings as APPLICATION tabs, in order: General with the settings no section names (left out when it would
 * be empty), then each declared section with its settings in the order it lists them. `key` is stable for a label, for the
 * tab's saved place. Sections that do not validate are ignored, so every setting still shows in General.
 *
 * With a section marked `subtab`, the first tab (key `general`) holds small tabs instead: General (left out when empty),
 * then each such section in order. The other sections stay tabs of their own after it.
 */
export function appSettingTabs<S extends { id: string }>(settings: readonly S[], sections: unknown): AppSettingTab<S>[] {
  const valid = (Array.isArray(sections) && !appSettingSectionErrors(sections, settings.map(s => s.id)).length ? sections : []) as AppSettingSection[];
  const byId = new Map(settings.map(s => [s.id, s] as const)), named = new Set(valid.flatMap(section => section.settings));
  const general = settings.filter(s => !named.has(s.id));
  const keys = new Set(['general']);
  const tab = (section: AppSettingSection): AppSettingTab<S> => {
    let key = `own-${slug(section.label)}`;
    for (let n = 2; keys.has(key); n++) key = `own-${slug(section.label)}-${n}`;
    keys.add(key);
    return { key, title: section.label.trim(), settings: section.settings.map(id => byId.get(id) as S) };
  };
  const generalTab: AppSettingTab<S>[] = general.length ? [{ key: 'general', title: 'General', settings: general }] : [];
  const tabs = valid.map(section => ({ subtab: !!section.subtab, tab: tab(section) }));
  if (!tabs.some(entry => entry.subtab)) return [...generalTab, ...tabs.map(entry => entry.tab)];
  return [
    { key: 'general', title: 'General', settings: [], subtabs: [...generalTab, ...tabs.filter(entry => entry.subtab).map(entry => entry.tab)] },
    ...tabs.filter(entry => !entry.subtab).map(entry => entry.tab),
  ];
}
