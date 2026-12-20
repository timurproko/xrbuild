# Proposal

## Why

While a hand mesh plugin installs its prerequisites, the Install prerequisites dialog log gained a new line for every 0.1 MB a download received and for every poll of the package step: a 53.3 MB download wrote 571 `download:` lines and the whole install about 600, burying the steps and their outcomes.

## What Changes

- Core logs a plugin setup's byte count once per whole percent instead of every time its MB figure changes.
- The job log keeps a byte count as one line of its step that updates in place: the next count of the same step replaces it, including the step's closing item count such as `packages: 12 of 12 (100%)`.
- Item counts, such as a self-check's modules, keep one line per item, and every other line is kept as it came.
- The job and its open pages, the setup dialog and the Jobs drawer, apply the same rule.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: how a plugin setup's progress appears in its job log.

## Impact

The control panel's plugin setup progress logging and the shared job line rules, their tests and the hand mesh plugin guide. Setup progress events, the dialog title and step counter, and saved data do not change.
