import { useEffect, useRef } from 'react';
import { drawStatusBar, type ConsoleTabView, type StatusBarModel } from '/features/console/status-bar.tsx';
import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const item = (id: string, label: string, over: object = {}) => ({ id, label, inMenu: id === 'restart', hidden: true, needed: false, disabled: false, tooltip: '', ariaLabel: label, ...over });
const base: StatusBarModel = {
  moreExpanded: false, moreItems: [],
  items: [item('restart', 'Restart'), item('update', 'Update')],
  reloading: { hidden: true, label: 'Restarting' }, working: { hidden: true, label: 'Rebuilding' },
};
const tab = (id: string, label: string, over: Partial<ConsoleTabView> = {}): ConsoleTabView => ({ id, label, shown: true, selected: false, current: false, tooltip: `Open ${label}`, ...over });
const tabs = (selected: string | null, over: Record<string, Partial<ConsoleTabView>> = {}) =>
  [['jobs', 'Jobs'], ['log', 'Logs'], ['debug', 'Debug']].map(([id, label]) => tab(id!, label!, { selected: selected === id, current: selected === id, ...over[id!] }));

/** The bar as the footer of every page draws it, held in its tile instead of the window's bottom edge. */
function Sample({ model, consoleTabs, name }: { model: StatusBarModel; consoleTabs: ConsoleTabView[]; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = document.createElement('footer'), menu = document.createElement('div');
    bar.className = 'ds-status-bar'; bar.setAttribute('aria-label', 'Status bar'); bar.setAttribute('data-react-root', '');
    Object.assign(bar.style, { position: 'relative', inset: 'auto', width: '100%', boxSizing: 'border-box' });
    menu.setAttribute('data-react-root', ''); menu.hidden = true;
    host.current!.append(bar, menu);
    // The bar names its tabs with fixed ids and draws after this effect; renaming keeps every tile's ids unique on the page.
    const rename = () => bar.querySelectorAll('[id]:not([data-tile-id])').forEach(node => { node.setAttribute('data-tile-id', ''); node.id = `${name}-${node.id}`; });
    const renamer = new MutationObserver(rename);
    renamer.observe(bar, { childList: true, subtree: true });
    const view = drawStatusBar(bar, menu, { more() {}, item() {}, moreItem() {}, tab() {}, tabKey() {}, showTab() {} });
    view.publishTabs(consoleTabs);
    view.publish(model);
    rename();
    return () => { renamer.disconnect(); view.dispose(); bar.remove(); menu.remove(); };
  }, [model, consoleTabs, name]);
  return <div ref={host} className="design-status-bar" />;
}

const items = (over: Record<string, object>) => base.items.map(entry => ({ ...entry, ...over[entry.id] }));
const itemsModel: StatusBarModel = { ...base, items: items({
  update: { hidden: false, needed: true, tooltip: 'Update available' },
}) };
const jobsModel: StatusBarModel = { ...base, working: { hidden: false, label: 'Rebuilding', tooltip: 'Rebuilding is running: Jobs shows its progress' } };
const restartingModel: StatusBarModel = { ...base, reloading: { hidden: false, label: 'Restarting', tooltip: 'The page stays as it is and the panel returns in a moment' } };

export default definePage({
  description: 'The bar along the bottom of every page: console tabs on the left, Update or a non-interactive progress label on the right. Rebuild and Restart live in More.',
  usedIn: 'Every page',
  variants: [
    { label: 'Update available', wide: true, node: <Sample name="design-status-items" model={itemsModel} consoleTabs={tabs(null)} /> },
    { label: 'Jobs (1 running) and Logs alert', wide: true, node: <Sample name="design-status-jobs" model={jobsModel} consoleTabs={tabs('jobs', { jobs: { busy: 1 }, log: { alert: true } })} /> },
    { label: 'Jobs (none running) and Logs alert', wide: true, node: <Sample name="design-status-jobs-idle" model={base} consoleTabs={tabs(null, { log: { alert: true } })} /> },
    { label: 'Jobs (12 running) and Logs alert', wide: true, node: <Sample name="design-status-jobs-twelve" model={base} consoleTabs={tabs(null, { jobs: { busy: 12 }, log: { alert: true } })} /> },
    { label: 'Logs', wide: true, node: <Sample name="design-status-logs" model={base} consoleTabs={tabs('log', { log: { alert: true } })} /> },
    { label: 'Restarting', wide: true, node: <Sample name="design-status-restarting" model={restartingModel} consoleTabs={tabs(null)} /> },
    { label: 'Updating', wide: true, node: <Sample name="design-status-updating" model={{ ...base, working: { hidden: false, label: 'Updating', tooltip: 'Updating is running: Jobs shows its progress' } }} consoleTabs={tabs(null)} /> },
  ],
  usage: {
    import: "import { mountStatusBar } from '/features/console/status-bar.js';",
    code: "const bar = mountStatusBar(document, { origin, actions: { update } });\nbar.set('update', { needed: true, reason: 'Update available' });",
    live: <Text variant="help" as="p">The bar at the bottom of this page is the real one.</Text>,
  },
});
