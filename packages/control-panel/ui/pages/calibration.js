import { pageLoading } from '../features/shell/page-loading.js';
import { mountToolNavigation, rebuildHostInPlace } from '../features/shell/navigation.js';
import { enhanceSelects, installDropdowns, installTooltips, installOverlayScrollbars, installRanges } from '../design-system/design-system.js';
import { toast, closeToast } from '../design-system/enhancers/toast.js';
import { installTabReorder } from '../design-system/enhancers/tab-reorder.js';
// Any tab strip the calibration module renders can be reordered by dragging, as on every other page.
installTabReorder(document);
const disposers = [mountToolNavigation(document.getElementById('calibration-menu-button'), document.getElementById('calibration-menu'), { origin: location.origin, current: 'calibration' }), installDropdowns(), installTooltips(), installOverlayScrollbars(document)];
let disposed = false;
/** Why calibration cannot run, as a toast that stays until it is resolved or dismissed, with its recovery action. */
function notice(value) {
  if (value?.available !== false) { closeToast('calibration-availability'); return; }
  const action = ['rebuild', 'plugins'].includes(value.recovery) ? {
    label: value.recovery === 'rebuild' ? 'Rebuild' : 'Plugins',
    onClick: () => {
      if (value.recovery === 'plugins') { location.assign('/plugins/'); return; }
      void rebuildHostInPlace(location.origin, { onComplete(job) { if (job?.state === 'done' && !disposed) location.reload(); } });
    },
  } : undefined;
  toast({ id: 'calibration-availability', title: 'Cameras unavailable', message: value.reason, tone: 'warn', action, timeoutMs: 0 });
}
addEventListener('pagehide', () => { disposed = true; disposers.reverse().forEach(dispose => dispose?.()); }, { once: true });
try {
  const response = await fetch('/api/calibration', { cache: 'no-store' });
  const value = await response.json();
  if (!response.ok || !value.available) { notice({ ...value, available: false, reason: value.reason || value.error || 'Calibration plugin is unavailable.' }); }
  else {
  const { mountCalibration } = await import(value.module);
  if (!disposed) {
    const dispose = await mountCalibration(document.getElementById('calibration-root'), { capture: value.capture, notice });
    if (disposed) { dispose?.(); } else {
      disposers.push(dispose);
      document.getElementById('calibration-root').hidden = false;
      notice(value.capture);
      disposers.push(enhanceSelects(), installRanges());
    }
  }
  }
} catch (error) { if (!disposed) notice({ available: false, reason: error.message }); }
finally { void pageLoading.finish(); }
