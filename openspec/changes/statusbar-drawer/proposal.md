# Proposal

## Why

The drawer repeats the status bar's view choices, and people have to open it to rearrange them. Background plugin checks also take space and attention even when no action is needed.

## What Changes

- Make Jobs, Logs, Debug and contributed views such as Recordings a single keyboard-accessible set of tabs at the right of the status bar. Keep open, switch and collapse behavior, and let people drag those items into a saved order even while the drawer is closed.
- Replace the drawer tab row with the active title alone in the current uppercase tab-label style, without an underline. Keep the counters, filters and end controls in place.
- Refresh provisional data and retry discovery-only read refusals silently. Only an attempted action that needs fresh services may explain why it could not start and ask the person to retry.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Move the activity console's only switcher to the status bar and keep plugin discovery invisible during normal use.
- `panel-plugin-contributions`: Make each contributed tab its own status-bar opener instead of rendering two controls.
- `hand-recorder`: Locate the existing Recordings tab in that same switcher, without changing recording controls or behavior.

## Impact

The panel console, status bar styling, discovery UI and refusal wording, related documentation, focused tests and affected packaged resource pins change. The existing tab system, storage keys, extension API and discovery protocol remain in use. No new dependency or migration is needed.
