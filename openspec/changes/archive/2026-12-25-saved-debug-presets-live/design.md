## Context

A managed run polls `GET /api/debug/overlay` and applies a new `config` whenever the run's live revision rises. Until now only the panel's live preset choice for a run (`POST /api/debug/overlay`) set that revision; library writes under `/api/debug/presets` refreshed only the shared overlay options.

## Decision

Before a library write the server reads what the saved presets give the running app: the run's live choice when it has one, else the presets it started with, composed as a launch composes them. After a successful write it reads again. When the cards differ from what the run was last given (its live config, or the reading before the write for a run still on its launch overlay), the run gets the new config with a new revision. The comparison leaves out the shared overlay options inside the composed preset, because they reach the run on their own and redraw it in place. Follow-ups run one at a time, so overlapping saves compare with what the previous follow-up gave the run.

## Risks

- A save that changes a shown preset replaces a preset picked in the app's toolbar, as other panel changes replace toolbar choices.
- Each library write during a run reads the library twice more; writes are person-paced board edits.
- The write's response is sent before the follow-up runs; the app takes the change on its next poll, within about 400 ms.
