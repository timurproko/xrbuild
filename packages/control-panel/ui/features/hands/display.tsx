// What the Hands viewport draws, as choices: the Display widget over the 3D view and the same switches at the top of the
// Display tab. hands.ts builds the model from the page's state (the provider, the filter and mesh layers, tracking and
// layer status) and publishes it; these components only draw it and report a toggle.
import { flushSync } from 'react-dom';
import { Checkbox, CollapseButton } from '../../design-system/components/index.ts';
import { SidebarStatusDot } from '../../design-system/composites/sidebar-list.tsx';
import { useStoredFlag } from '../../shared/storage.ts';
import { createStore, useStore } from '../../state/store.ts';

export interface DisplayChoice {
  key: string;
  label: string;
  /** The choice can draw: a layer whose prerequisites are missing is shown disabled and unchecked. */
  ready: boolean;
  /** The name a hover hint uses, longer than `label` for a mesh layer. */
  fullName: string;
  /** The state badge after the name (tracking for the skeleton, the layer state for the mesh). */
  badge: { text: string; tone: string } | null;
}
export interface DisplayGroup { heading: string; choices: DisplayChoice[] }
export interface DisplayModel {
  /** The choices that are on. */
  value: string[];
  groups: DisplayGroup[];
  toggle(key: string, on: boolean): void;
  /** The widget is folded to its heading. The page remembers the choice per browser. */
  collapsed: boolean;
  setCollapsed(collapsed: boolean): void;
}

export const displayStore = createStore<DisplayModel>();

/** Publishes and draws at once: the page and its callers read the checkboxes right after a change, as they did when the page built them itself. */
export function publishDisplay(model: DisplayModel) { flushSync(() => displayStore.publish(model)); }
const hint = (choice: DisplayChoice) => `Install ${choice.fullName}'s prerequisites in the Layers tab first`;
const isOn = (model: DisplayModel, choice: DisplayChoice) => choice.ready && model.value.includes(choice.key);

function DisplayCount({ model }: { model: DisplayModel | null }) {
  if (!model) return null;
  const choices = model.groups.flatMap(group => group.choices);
  return <>{`${choices.filter(choice => isOn(model, choice)).length} of ${choices.length}`}</>;
}

/** Where the widget's fold is remembered; the page writes it, and the widget reads it for the first paint, before the page has published anything. */
const FOLD_KEY = 'xrb.hands.displayCollapsed';

/**
 * The widget over the 3D view. Its parts that never change (the heading, the hidden field the page reads the choices
 * from) are always there, so the page can adopt them before it publishes a model.
 */
export function DisplayWidget() {
  const { model } = useStore(displayStore);
  const [remembered] = useStoredFlag(FOLD_KEY);
  const collapsed = model?.collapsed ?? remembered;
  return (
    <div id="hands-display" className="hands-display-widget" role="group" aria-labelledby="hands-display-title" data-collapsed={collapsed ? '' : undefined}>
      <div className="hands-display-head">
        <span id="hands-display-title" className="label">Display</span><span id="hands-display-count" className="hands-display-count"><DisplayCount model={model} /></span>
        <CollapseButton id="hands-display-toggle" className="hands-display-toggle" name="hands-display" controls="hands-display-choices" collapsed={collapsed} label="display options" verbs={['Hide', 'Show']}
          onToggle={() => model?.setCollapsed(!collapsed)} />
      </div>
      {/* No defaultValue: React writes it back into a hidden input's value on every redraw, which would undo the
          page's latest choice. The page owns this value and reads an empty field as the default, skeleton and mesh. */}
      <input id="hands-display-options" type="hidden" />
      <div id="hands-display-choices" className="hands-display-choices"><DisplayChoices model={model} /></div>
    </div>
  );
}

/**
 * The widget's rows. Each row holds its badge's space, so the box keeps one width as states come and go.
 * A choice's checkbox is controlled: it shows what the model says, and a click asks the page to change it.
 */
function DisplayChoices({ model }: { model: DisplayModel | null }) {
  if (!model) return null;
  return (
    <>
      {model.groups.map(group => [
        <span key={`${group.heading}:heading`} className="hands-display-group">{group.heading}</span>,
        ...group.choices.map(choice => (
          <label key={choice.key} className="hands-display-check" data-tooltip={choice.ready ? choice.fullName : hint(choice)}>
            <input type="checkbox" checked={isOn(model, choice)} disabled={!choice.ready} onChange={event => model.toggle(choice.key, event.target.checked)} />
            <span className="hands-display-name">{choice.label}</span>
            {model.collapsed && choice.key === 'mesh' && choice.badge?.tone === 'busy' ? <SidebarStatusDot inline plugin phase="warn" label={choice.badge.text} /> : null}
            <span className="hands-display-slot">
              <span className="hands-display-state" data-tone={choice.badge?.tone ?? ''} data-empty={choice.badge ? undefined : ''}>{choice.badge?.text ?? ''}</span>
            </span>
          </label>
        )),
      ])}
    </>
  );
}

/** One Display checkbox as a list draws it, whichever surface (the page's tab or the Apps dialog) owns the state. */
export interface DisplayToggle { key: string; label: string; checked: boolean; disabled: boolean; hint?: string }

/** The Display group of checkboxes. `choiceAttribute` names the data attribute each box carries its key in, when a script or test finds it that way. */
export function DisplayToggles({ choices, onToggle, choiceAttribute, ...group }: { choices: DisplayToggle[]; onToggle(key: string, on: boolean): void; choiceAttribute?: string } & { id?: string; [attribute: `data-${string}`]: string | undefined }) {
  return (
    <div className="hands-display-toggles" role="group" aria-label="Display" {...group}>
      {choices.map(choice => (
        <Checkbox key={choice.key} label={choice.label} {...(choiceAttribute ? { [choiceAttribute]: choice.key } : {})} hint={choice.hint} checked={choice.checked} disabled={choice.disabled}
          onChange={event => onToggle(choice.key, event.target.checked)} />
      ))}
    </div>
  );
}

/** The Display tab's own checkboxes: the same choices, named by provider and layer. */
export function PageDisplayToggles() {
  const { model } = useStore(displayStore);
  if (!model) return null;
  const choices = model.groups.flatMap(group => group.choices).map(choice => ({ key: choice.key, label: choice.label, checked: isOn(model, choice), disabled: !choice.ready, hint: choice.ready ? undefined : hint(choice) }));
  return <DisplayToggles id="hands-display-show" choices={choices} onToggle={(key, on) => model.toggle(key, on)} choiceAttribute="data-show-choice" />;
}
