# Proposal

## Why

A development panel needs the installed workspace's integrations and projects without changing that installation. Selecting the original workspace directly shares settings, native output and Git operations with its live panel.

## What Changes

- Add an explicit development launch command that snapshots an existing workspace into ignored task-local storage, including installed native and declared hand-processing runtimes.
- Reuse snapshots without copying on ordinary relaunch; warn when source plugins change and offer one explicit refresh flag with a retained backup.
- Isolate settings and home-based runtime state, refuse Update in snapshot mode, and document safe concurrent panel use.

## Capabilities

### New Capabilities

### Modified Capabilities

- `control-panel`: add safe isolated development launches alongside existing workspace selection.

## Impact

Control-panel development tooling, launch guards, targeted fixture tests and development documentation. No private source, runtime assets or Git history enter tracked core files. Normal workspace selection remains compatible.
