import { CompactFields, Field, IconButton, SelectField, Switch } from '../../../design-system/components/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';

/** DEBUG: the presets, then the Overlay switch and the Close button sharing the next column, saved for the app's next runs. */
function Debug({ model }: SectionProps) {
  const { layouts, overlay, closeButton } = model.debug!;
  return (
    <div className="settings-grid">
      <SelectField label="Presets" {...layouts} />
      <CompactFields>
        <Field as="div" label={<span id="settings-debug-overlay-label">Overlay</span>}>
          <span className="settings-debug-switch" data-tooltip={overlay.empty ? 'Choose a preset to show the overlay' : undefined}>
            <Switch id="settings-debug-overlay" aria-labelledby="settings-debug-overlay-label" data-no-tooltip="" defaultChecked={overlay.on} disabled={overlay.empty} />
          </span>
        </Field>
        <Field as="div" label={<span id="settings-close-button-label">Close button</span>}>
          <span className="settings-debug-switch" data-tooltip="An X in the top-right corner closes the app (fullscreen desktop runs and station builds)">
            <Switch name="closeButton" id="settings-close-button" aria-labelledby="settings-close-button-label" data-no-tooltip="" defaultChecked={closeButton} />
          </span>
        </Field>
      </CompactFields>
    </div>
  );
}

/** The gear beside the DEBUG title: the overlay settings every app shares, in a dialog like the Hands one. */
function DebugOverlayAction() {
  return <IconButton icon="settings" label="Overlay settings" tooltip="Overlay settings" data-debug-overlay-settings="" />;
}

registerSection({ key: 'debug', title: 'Debug', when: (features, model) => features.includes('debug') && !!model.debug, Component: Debug, HeadingAction: DebugOverlayAction });
