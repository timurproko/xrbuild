# Proposal

## Why

The approved integrated preview improves startup, maintenance, isolated development and running-app Hands controls as one coherent control-panel workflow. One delivery change must describe the entire implemented pull request instead of leaving four independent active plans with overlapping or outdated requirements.

## What Changes

- Polish startup port-conflict progress and suppress the setup-continuation hint during an explicitly confirmed Stop and switch.
- Cancel owned Update and Rebuild work safely, preserve retry state, prevent duplicate phases and classify cancelled jobs separately from failure.
- Provide an opt-in isolated development launcher that copies workspace integrations, installed runtime assets, projects and settings, reuses snapshots and supports deliberate backup-preserving refresh without source write-back.
- Tune the running app through volatile acknowledged Hands overrides; keep acquisition fixed, drawing controls independent and the locked preset control icon-only. Match Apps choices to named Hands presets without Default and remove the Mesh context footer.
- Present built and separate dev-origin browser runtime notices as isolated shared toasts, omit empty plugin Settings, use the chosen Debug zigzag with plain-text navigation and remove Hands Monitor controls without rewriting legacy settings.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: startup and cancellation, isolated development storage, app preset resolution, preview notifications and plugin presentation.
- `hands-module`: run-only tuning and drawing, stable icon-only preset locking, footer removal and the smaller reference scene.

## Impact

The implemented scope spans the startup bootstrap, control-panel server/UI, owned job and checkout runners, development launcher, runtime profile/drawing consumer and focused tests/documentation. This consolidation changes planning artifacts only; it introduces no additional product behavior, dependencies, device operations, native ABI or persistent-state schema.

This change supersedes `port-modal-polish`, `isolated-dev-workspace`, `hands-live-tuning` and `polish-panel-ui`. Their implemented tasks are regrouped into the pull request's five existing outcomes; their original plans remain recoverable in the merged feature history. Canonical specs and archival are left to delivery automation.
