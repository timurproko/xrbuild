# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A supported browser keeps the outgoing panel view and Reloading label while the replacement initializes.
- If no old frame is available, the replacement shows loading feedback until its content is ready.
- The replacement takes over at the same address without adding a browser history entry.
- Apps keeps its existing document when the panel restarts with unchanged browser files.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "retain-reloading-panel-view",
  "sourcePr": 318,
  "archive": "openspec/changes/archive/2026-12-20-retain-reloading-panel-view/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-retain-reloading-panel-view/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "f78259121eb396f37defb666749ce0d895526c39",
  "acceptanceScenarios": [
    "A supported browser keeps the outgoing panel view and Reloading label while the replacement initializes.",
    "If no old frame is available, the replacement shows loading feedback until its content is ready.",
    "The replacement takes over at the same address without adding a browser history entry.",
    "Apps keeps its existing document when the panel restarts with unchanged browser files."
  ],
  "archiveDigest": "e4963235b3dd7f027d4222fcb566c5d01bb8c64ef31b5e45ec2aafcae9f3aad6",
  "specDigest": "4f36a0a65ff790ad8afc9d7e2d5cdc8c5e27ab92879d1bb97c9a75d731a9d2e4",
  "tasksDigest": "8b6cd0be758e966e4ae4e86342238a4919234117de40ed905fd2120e72528a98",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
