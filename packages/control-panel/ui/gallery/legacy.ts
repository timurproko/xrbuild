// The old Design address was /design?case=<case>&state=<state>. A saved link opens the page that now shows that case.
const CASES: Record<string, string | Record<string, string>> = {
  main: { typography: 'typography', actions: 'button', fields: 'field', navigation: 'tabs', status: 'badge', layout: 'stack', media: 'code-block', '': 'colors' },
  dialogs: { loading: 'job-progress', progress: 'job-progress', success: 'job-progress', failure: 'job-progress', confirmation: 'ask-dialog', question: 'ask-dialog', message: 'ask-dialog', error: 'error-dialog', '': 'dialog' },
  'prerequisite-setup': 'prerequisites',
  'publisher-account': 'publisher',
  'controller-map': 'controller-map',
  tokens: { scales: 'spacing', '': 'colors' },
  'install-dependencies': 'dependencies',
  'react-blocks': { buttons: 'button', text: 'badge', fields: 'select', choices: 'input', controls: 'switch', navigation: 'tabs', tabs: 'tabs', cards: 'card', layout: 'stack', panes: 'split-pane', '': 'select' },
  'react-composites': { dialogs: 'dialog', progress: 'progress-dialog', fields: 'setting-field', drawn: 'setting-field', menus: 'menu', empty: 'empty', names: 'name-editor', '': 'dialog' },
  'react-settings': 'tabs',
  'react-workflow': 'workflow-card',
};

/** The page an old ?case= (and ?state=) link stands for, or null when the link names no old case. */
export function legacyPage(kase: string | null, state: string | null): string | null {
  if (kase === null || !Object.hasOwn(CASES, kase)) return state === null ? null : 'dependencies';
  const target = CASES[kase]!;
  if (typeof target === 'string') return target;
  return target[state ?? ''] ?? target[''] ?? null;
}
