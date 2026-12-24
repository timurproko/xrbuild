// The Hands page: header, the 3D view with its tools, the splitter and the side panel. It is one React root
// (`data-react-root`, made by boot.tsx) built from the design system. What the page's controllers own is a model
// (state/hands-page-store.ts) they publish and a set of callbacks a choice comes back through. Six parts are islands that scripts own
// and mark `data-react-island`: the header run control and frame-rate dock, the view's run and frame-rate slots
// (hands-live-controls.js fills them and hands-shell.js moves them into the fullscreen view), the 3D canvas (hands-view.js),
// and the fullscreen button (hands-shell.js rewrites its icon). The marker lets the design-system enhancers work inside
// them; React renders them once and never again. hands-presets.js adds a seventh, the presets slot, to the tab strip.
import { memo } from 'react';
import { Button, Field, Header, IconButton, NumberInput, NumberSlider, Panel, Select, SelectField, SplitPane, Stack, Swatch } from '../../design-system/components/index.ts';
import { Recovery } from '../../design-system/composites/index.ts';
import { DisplayWidget } from './display.tsx';
import { LayersFrame } from './layers.tsx';
import { useHandsPage, VIEW_CHOICES, type Choice } from '../../state/hands-page-store.ts';
import { HandsTabs } from './tabs.tsx';
import { HANDS_PAGE_PREFIX } from '../../state/hands-adjustments-store.ts';

const toModel = (choices: Choice[]) => ({
  options: choices.map(choice => choice.value),
  labels: Object.fromEntries(choices.map(choice => [choice.value, choice.label])),
  disabledOptions: choices.filter(choice => choice.disabled).map(choice => choice.value),
  raw: true,
});

/** The brand, the page menu's button, the run control and the frame-rate dock. */
const HeaderParts = memo(function HeaderParts() {
  return (
    <>
      <h1 className="xrb-brand">XR Build <button id="hands-menu-button" className="xrb-product-menu" type="button" aria-haspopup="menu" aria-expanded="false">Hands</button></h1>
      {/* Present and disabled from the first paint; the live controls adopt it once loaded. */}
      <div className="hands-header-run xrb-run-control" data-react-island=""><div id="hands-session-actions" className="hands-session-actions" data-panel-run-control>
        <button type="button" id="hands-start-stop" className="xrb-run-button" aria-label="Start" data-tooltip="Start" disabled>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m5 3 7 5-7 5Z" fill="currentColor" /></svg><span className="xrb-visually-hidden">Start</span>
        </button>
        <button type="button" className="xrb-run-button xrb-run-pause" id="hands-pause" data-run-pause aria-label="Pause" disabled />
        <span id="hands-live-state" className="xrb-run-status" role="status" data-tone="idle">Ready</span>
      </div></div>
      <span className="spacer" />
      <div id="hands-stats" className="stats-dock" data-header-rates="hands" data-react-island="" aria-label="Hands frame rates" />
    </>
  );
});

/** Fullscreen rewrites this button's icon and name itself, so it draws once. */
const FullscreenButton = memo(function FullscreenButton() {
  return <IconButton id="hands-fullscreen" icon="fullscreen" label="Enter fullscreen" data-app-icon="fullscreen" data-no-tooltip="" data-react-island="" />;
});

function ViewTools() {
  const { view, fullscreen, on } = useHandsPage();
  return (
    <div className="hands-view-tools xrb-controls-small">
      <Select name="view" value={JSON.parse(view)} multiple summary="View" {...toModel(VIEW_CHOICES)} onChange={on.view} attributes={{ id: 'hands-view-options' }}
        buttonAttributes={{ 'aria-label': 'View options', 'data-no-tooltip': '' }} />
      <Button id="hands-view-reset" aria-label="Reset view" data-no-tooltip="" onClick={on.resetView}>Reset</Button>
      <span className="spacer" />
      <div className="hands-view-stats" data-react-island="" />
      {/* Shown only in fullscreen, where the side panel starts hidden. */}
      <IconButton id="hands-sidebar-toggle" icon="sidebar" label={fullscreen.sidebarOpen ? 'Hide sidebar' : 'Show sidebar'} aria-controls="hands-panel" aria-expanded={fullscreen.sidebarOpen}
        data-no-tooltip="" hidden={!fullscreen.active} onClick={on.toggleSidebar} />
      <FullscreenButton />
    </div>
  );
}

function ObjectPosition() {
  const { position, on } = useHandsPage();
  return (
    <Field as="div" label="Object position (mm)">
      <span className="hands-xyz">
        {(['x', 'y', 'z'] as const).map(axis => (
          <label key={axis} className="hands-xyz-field"><span>{axis.toUpperCase()}</span>
            <NumberInput label={`Object ${axis.toUpperCase()} (mm)`} id={`hands-object-${axis}`} data-object-axis={axis} aria-label={`Object ${axis.toUpperCase()} (mm)`} min={-300} max={300} step={1}
              value={position[axis]} onChange={event => on.position(axis, event.currentTarget.valueAsNumber)} />
          </label>
        ))}
      </span>
    </Field>
  );
}

function SetupForm() {
  const { provider, animation, object, grid, on } = useHandsPage();
  return (
    <form id="hands-form" className="xrb-stack" onSubmit={event => event.preventDefault()}>
      <SelectField label="Skeleton provider" name="provider" value={provider.value} {...toModel(provider.choices)} placeholder="Choose a provider" disabled={provider.disabled}
        title={provider.title || undefined} onChange={on.provider} attributes={{ id: 'hands-provider', disabled: provider.disabled || undefined }} buttonAttributes={{ 'aria-label': 'Skeleton provider' }} />
      <Field id="hands-animation-field" hidden={!animation.visible} label="Animation">
        <Select name="animation" value={animation.value} {...toModel(animation.choices)} disabled={animation.disabled} onChange={on.animation}
          attributes={{ id: 'hands-animation', disabled: animation.disabled || undefined }} buttonAttributes={{ 'aria-label': 'Synthetic hands animation' }} />
      </Field>
      <SelectField label="Object" name="object" value={object.value} {...toModel(object.choices)} onChange={on.object} attributes={{ id: 'hands-object' }} buttonAttributes={{ 'aria-label': 'Object' }} />
      <ObjectPosition />
      <Field as="div" label="Grid">
        <NumberSlider className="hands-number-row" label="Grid opacity" min={0} max={1} step={0.01} value={grid.opacity} onChange={on.gridOpacity}
          numberProps={{ id: 'hands-grid-opacity', 'aria-label': 'Grid opacity' }} sliderProps={{ id: 'hands-grid-opacity-range', 'aria-label': 'Grid opacity slider' }}
          after={<span className="xrb-inline-icons"><Swatch id="hands-grid-color" label="Choose grid color" color={grid.color} onClick={event => on.gridColor(event.currentTarget)} /></span>} />
      </Field>
    </form>
  );
}

function Setup() {
  const { tab, message, recovery, on } = useHandsPage();
  return (
    <div id="hands-setup" className="xrb-sidebar-content xrb-stack hands-source" role="tabpanel" aria-labelledby={`${HANDS_PAGE_PREFIX}-tab-setup`} hidden={tab !== 'setup'}>
      <SetupForm />
      <p id="hands-message" className="field-error" role="alert" hidden>{message}</p>
      {/* Recovery is the toast's; this block holds the controllers' state for it. */}
      <Recovery id="hands-source-recovery" hidden={!recovery.visible} discard={recovery.discard} onRetry={on.retry} onDiscard={on.discard}
        retryAttributes={{ id: 'hands-source-retry' }} discardAttributes={{ id: 'hands-source-discard' }} />
    </div>
  );
}

export function HandsPage() {
  const { tab, overflow, dots, viewError, fullscreen, on } = useHandsPage();
  return (
    <>
      <Header wrap><HeaderParts /></Header>
      <SplitPane id="hands-workspace" data-page-content data-page-pending aria-label="Hands workspace" data-sidebar-open={fullscreen.sidebarOpen ? '' : undefined}
        splitter={{ id: 'hands-splitter', className: 'hands-splitter', label: 'Resize side panel', controls: 'hands-workspace' }}
        first={
        <Panel flush id="hands-viewport" className="hands-viewport" aria-label="3D hand view">
          <canvas id="hands-canvas" aria-label="Shared SDK hand view" data-react-island="" />
          <ViewTools />
          <div className="hands-view-run" aria-label="Hand session" data-react-island="" />
          <DisplayWidget />
          <p id="hands-view-error" className="field-error hands-view-error" role="alert" hidden={!viewError}>{viewError}</p>
        </Panel>
        }
        second={
        <Panel id="hands-panel" className="hands-panel" aria-label="Hand setup and adjustments">
          <HandsTabs selected={tab} onSelect={on.selectTab} overflow={overflow} dots={dots} />
          <Setup />
          <Stack id="hands-post-panel" className="xrb-sidebar-content hands-layers" data-tab-panel="post" role="tabpanel" aria-labelledby={`${HANDS_PAGE_PREFIX}-tab-post`} hidden={tab !== 'post'}><LayersFrame /></Stack>
          <div id="hands-adjustments-root" className="xrb-sidebar-content xrb-stack" hidden={tab !== 'geometry' && tab !== 'appearance'} />
        </Panel>
        } />
      <div id="hands-menu" className="menu xrb-menu panel-menu" role="menu" aria-label="XR Build navigation" hidden />
    </>
  );
}
