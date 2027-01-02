## Why

After Update, the replacement panel repeats a component readiness check and performs revision and resume reads after the old worker exits, extending the time before the panel answers.

## What changes

- Read loaded core and workspace revisions and check for pending workspace plugin work while the replacement prepares.
- Retain the full application component readiness check during activation: the measured content proof was not faster.
- Keep service construction, workspace plugin work and the listener after the old worker exits.
- Hold and replay unfinished old-panel host status reads at the handoff so those read-only checks cannot delay it.

## Capabilities

### Modified capabilities
- `control-panel`: Warm handoff prepares service-free Update work early without weakening component freshness or exclusive ownership.

## Impact

The worker startup, Update continuation and plugin service discovery paths change. There are no new dependencies or panel UI changes. Extension visibility is separate work.
