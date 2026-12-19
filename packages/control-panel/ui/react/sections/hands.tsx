import { IconButton, SelectField } from '../blocks.tsx';
import { registerSection, type SectionProps } from '../registry.ts';

/** The preset's readiness, then what the hand plugins use, on one line beside the dropdown (fitted to it by app.js). */
function StatusChips({ model }: SectionProps) {
  const { status, inUse, presetId } = model.hands!;
  return (
    <span className="status-chips">
      <span className={`state ${status?.tone ?? 'neutral'}`} data-hands-preset-status={presetId} data-hands-project={model.ownerId}
        data-tooltip={status?.label ? status.tooltip : undefined} hidden={!status?.label}>{status?.label ?? ''}</span>
      <span className="state neutral status-chips-more" tabIndex={0} aria-label="All values" hidden>…</span>
      {inUse.map(item => (
        <span key={item.text} className={`state ${item.running ? 'ok' : 'neutral'}`} data-hands-in-use
          data-tooltip={item.running ? 'In use by the running app' : 'Selected; used when the app runs'}>{item.text}</span>
      ))}
    </span>
  );
}

// The gear opens this preset's Hands adjustments (Transform, Display) in a dialog, also while the app runs.
function HandsHeading({ model }: SectionProps) {
  const { presetId } = model.hands!;
  return (
    <div className="component-settings-heading">
      <h2>Hands</h2>
      <IconButton icon="settings" label="Adjust Hands" tooltip="Adjust Hands" data-hands-adjust={presetId} disabled={!presetId} />
    </div>
  );
}

function Hands(props: SectionProps) {
  const { select, presetId } = props.model.hands!;
  return <div className="settings-grid"><SelectField label="Preset" {...select} after={presetId ? <StatusChips {...props} /> : undefined} /></div>;
}

registerSection({
  key: 'hands', title: 'Hands', when: (features, model) => features.includes('hands') && !!model.hands, Component: Hands, Heading: HandsHeading,
});
