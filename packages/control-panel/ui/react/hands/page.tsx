// The Hands page: header, the 3D view with its tools, the splitter and the side panel. hands.js adopts these nodes by id
// (the session, the provider choice and the editors mount into them), so React draws each once and the controllers own
// them after: a node a script moves (the run control into the fullscreen view) or an enhancer wraps (a select) is never
// redrawn. The 3D canvas is the imperative island: React draws the element, hands-view.js draws into it.
import { useRef } from 'react';
import { iconSvg } from '../../design-system.js';
import { DisplayWidget } from './display.tsx';
import { HandsTabs, HANDS_TABS } from './tabs.tsx';

const TAB_KEY = 'xrb.hands.tab';
const VIEW_OPTIONS = { grid: 'Grid', axes: 'Axes', object: 'Object' };
const ANIMATIONS = [['still', 'Still'], ['wave', 'Wave'], ['pinch', 'Pinch'], ['grab', 'Grab'], ['point', 'Point and tap'], ['count', 'Count'], ['circle', 'Circle']];
const OBJECTS = [['cube', 'Cube'], ['sphere', 'Sphere'], ['suzanne', 'Suzanne']];

/** The tab remembered in this browser, shown from the first paint; Setup when none (or storage is blocked). */
function rememberedTab(): string {
  try {
    const saved = localStorage.getItem(TAB_KEY) ?? '';
    return HANDS_TABS.some(tab => tab.key === saved) ? saved : 'setup';
  } catch { return 'setup'; }
}

function ObjectPosition() {
  return (
    <div className="xrb-field-label">Object position (mm)
      <span className="hands-xyz">
        {(['x', 'y', 'z'] as const).map(axis => (
          <label key={axis} className="hands-xyz-field"><span>{axis.toUpperCase()}</span>
            <input type="number" id={`hands-object-${axis}`} data-object-axis={axis} aria-label={`Object ${axis.toUpperCase()} (mm)`} min={-300} max={300} step={1} />
          </label>
        ))}
      </span>
    </div>
  );
}

export function HandsPage() {
  const tab = useRef(rememberedTab()).current;
  return (
    <>
      <header className="xrb-app-bar xrb-app-bar--wrap">
        <h1 className="xrb-brand">XR Build <button id="hands-menu-button" className="xrb-product-menu" type="button" aria-haspopup="menu" aria-expanded="false">Hands</button></h1>
        {/* Present and disabled from the first paint; live controls adopt it once loaded. */}
        <div className="hands-header-run xrb-run-control"><div id="hands-session-actions" className="hands-session-actions" data-panel-run-control>
          <button type="button" id="hands-start-stop" className="xrb-run-button" aria-label="Start" data-tooltip="Start" disabled>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m5 3 7 5-7 5Z" fill="currentColor" /></svg><span className="xrb-visually-hidden">Start</span>
          </button>
          <button type="button" className="xrb-run-button xrb-run-pause" id="hands-pause" data-run-pause aria-label="Pause" disabled />
          <span id="hands-live-state" className="xrb-run-status" role="status" data-tone="idle">Ready</span>
        </div></div>
        <span className="spacer" />
        <div id="hands-stats" className="stats-dock" data-header-rates="hands" aria-label="Hands frame rates" />
      </header>
      <main id="hands-workspace" className="xrb-workspace-layout" data-page-content data-page-pending aria-label="Hands workspace">
        <section id="hands-viewport" className="xrb-card hands-viewport" aria-label="3D hand view">
          <canvas id="hands-canvas" aria-label="Shared SDK hand view" />
          <div className="hands-view-tools xrb-controls-small">
            <div className="dropdown" data-multi="true" data-summary="View" data-options={Object.keys(VIEW_OPTIONS).join('|')} data-labels={JSON.stringify(VIEW_OPTIONS)}>
              <input id="hands-view-options" type="hidden" defaultValue="[]" />
              <button type="button" className="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="View options" data-no-tooltip>View</button>
            </div>
            <button id="hands-view-reset" type="button" aria-label="Reset view" data-no-tooltip>Reset</button>
            <span className="spacer" />
            <div className="hands-view-stats" />
            <button id="hands-fullscreen" type="button" className="xrb-icon-button" data-app-icon="fullscreen" aria-label="Enter fullscreen" data-no-tooltip />
            {/* Shown only in fullscreen, where the side panel starts hidden; hands-shell.js shows it and keeps its state. */}
            <button id="hands-sidebar-toggle" type="button" className="xrb-icon-button" aria-label="Show sidebar" aria-controls="hands-panel" aria-expanded="false" data-no-tooltip hidden dangerouslySetInnerHTML={{ __html: iconSvg('sidebar') }} />
          </div>
          <div className="hands-view-run" aria-label="Hand session" />
          <DisplayWidget />
          <p id="hands-view-error" className="field-error hands-view-error" role="alert" hidden />
        </section>
        <div id="hands-splitter" className="hands-splitter" role="separator" aria-orientation="vertical" aria-label="Resize side panel" aria-controls="hands-workspace" tabIndex={0} />
        <section id="hands-panel" className="xrb-card hands-panel" aria-label="Hand setup and adjustments">
          {/* Present from the first paint; the adjustment editor adopts these tabs when it loads. */}
          <HandsTabs selected={tab} />
          <div id="hands-setup" className="xrb-sidebar-content xrb-stack hands-source" hidden={tab !== 'setup'}>
            <form id="hands-form" className="xrb-stack">
              <label className="xrb-field-label" htmlFor="hands-provider">Skeleton provider<select id="hands-provider" name="provider" aria-label="Skeleton provider" disabled /></label>
              <label className="xrb-field-label" htmlFor="hands-animation" id="hands-animation-field" hidden>Animation
                <select id="hands-animation" aria-label="Synthetic hands animation">{ANIMATIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              </label>
              <label className="xrb-field-label" htmlFor="hands-object">Object
                <select id="hands-object" aria-label="Object">{OBJECTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              </label>
              <ObjectPosition />
              <div className="xrb-field-label">Grid
                <span className="hands-number-row">
                  <input type="number" id="hands-grid-opacity" aria-label="Grid opacity" min={0} max={1} step={0.01} />
                  <input className="xrb-range" type="range" id="hands-grid-opacity-range" aria-label="Grid opacity slider" min={0} max={1} step={0.01} />
                  <span className="xrb-inline-icons"><button type="button" id="hands-grid-color" className="xrb-swatch" aria-label="Choose grid color" aria-haspopup="dialog" /></span>
                </span>
              </div>
            </form>
            <p id="hands-message" className="field-error" role="alert" hidden />
            <div className="xrb-button-row" id="hands-source-recovery" hidden><button id="hands-source-retry" className="small" type="button">Retry</button><button id="hands-source-discard" className="small" type="button" hidden>Use saved</button></div>
          </div>
          <div id="hands-post-panel" className="xrb-sidebar-content xrb-stack hands-layers" data-tab-panel="post" hidden={tab !== 'post'} />
          <div id="hands-adjustments-root" className="xrb-sidebar-content xrb-stack" hidden />
        </section>
      </main>
      <div id="hands-menu" className="menu xrb-menu panel-menu" role="menu" aria-label="XR Build navigation" hidden />
    </>
  );
}
