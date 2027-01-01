import { pageLoading } from '../features/shell/page-loading.js';
import { mountToolNavigation } from '../features/shell/navigation.js';
import { installTooltips, installOverlayScrollbars, installTabs, installIcons, installRanges, installNumberSteppers, mountPositionPicker, enhanceSelects, installDropdowns } from '../design-system/design-system.js';
import { toast, closeToast } from '../design-system/enhancers/toast.js';
import { mountRightPanelSplitter } from '../features/hands/right-panel-splitter.js';
import { mountTests, prefetchTests } from '../features/debug/test-workspace.tsx';
import { mountDebugRun } from '../features/debug/debug-run.js';
import { mountPresetMenu } from '../features/shell/preset-menu.js';
import { mountShortcutRecorder } from '../shared/shortcut-ui.ts';
import { openWidgetItemsDialog } from '../features/apps/debug-widget-items-dialog.tsx';

// The core Debug page: shell, route and menu entry. The board, card library and presets come from the plugin
// that exports the debug module; without it the page says so and offers Plugins.
const root = document.getElementById('debug-root');
const disposers = [mountToolNavigation(document.getElementById('debug-menu-button'), document.getElementById('debug-menu'), { origin: location.origin, current: 'debug', tools: [{ id: 'debug', label: 'Debug', url: new URL('/debug/', location.origin).href }] }), installTooltips(), installOverlayScrollbars(document), installRanges(document), installNumberSteppers(document), installTabs(), installIcons(), enhanceSelects(), installDropdowns()];
let disposed = false;
addEventListener('pagehide', () => { disposed = true; disposers.reverse().forEach(dispose => dispose?.()); }, { once: true });
const notify = (message, tone = 'warn') => toast({ id: 'debug-notice', title: 'Debug', message, tone, timeoutMs: tone === 'warn' ? 8000 : 4000 });
// The tests' reads start now, beside the board's, rather than after the board has drawn.
prefetchTests();
try {
  const status = await fetch('/api/debug', { cache: 'no-store' }).then(r => r.json());
  if (!status.available) {
    toast({ id: 'debug-availability', title: 'Debug unavailable', message: status.reason || 'The Debug plugin is unavailable.', tone: 'warn', timeoutMs: 0, action: { label: 'Plugins', onClick: () => location.assign('/plugins/') } });
  } else {
    closeToast('debug-availability');
    const { mountDebugBoard } = await import(status.board);
    if (!disposed) {
      const dispose = await mountDebugBoard(root, { notify, presetMenu: mountPresetMenu, shortcutRecorder: mountShortcutRecorder, positionPicker: mountPositionPicker, itemsDialog: openWidgetItemsDialog });
      if (disposed) dispose(); else {
        disposers.push(dispose); root.hidden = false;
        disposers.push(mountRightPanelSplitter(root, document.getElementById('debug-splitter'), { key: 'xrb.debug.panelWidth', property: '--debug-panel-w', panel: '#debug-sidebar', resizingClass: 'debug-resizing' }));
        disposers.push(mountDebugRun(root, { notify }));
        const tests = await mountTests(document.getElementById('debug-test-workspace'), root, document.getElementById('debug-start-stop').parentElement, notify);
        if (disposed) tests(); else disposers.push(tests);
      }
    }
  }
} catch (error) { if (!disposed) notify(error.message); }
finally { void pageLoading.finish(); }
