# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A clean independent workspace can resume tracking the fetched default without moving its former branch.
- The Update dialog explains when uncommitted changes or commits absent from the fetched default prevent recovery.
- Starting an app does not restore the offer for an applied commit, even before a new background check succeeds.
- A later remote default-branch commit can make Update available again.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "recover-panel-workspace-update",
  "sourcePr": 340,
  "archive": "openspec/changes/archive/2026-12-21-recover-panel-workspace-update/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-21-recover-panel-workspace-update/acceptance.md",
  "finalizedDate": "2026-12-21",
  "specBaseSha": "c0a3b2a3dce2a51e63a160401c8f345bda942ec3",
  "acceptanceScenarios": [
    "A clean independent workspace can resume tracking the fetched default without moving its former branch.",
    "The Update dialog explains when uncommitted changes or commits absent from the fetched default prevent recovery.",
    "Starting an app does not restore the offer for an applied commit, even before a new background check succeeds.",
    "A later remote default-branch commit can make Update available again."
  ],
  "archiveDigest": "23f1df4fcffad260ea15d1f34d8a3c38d0d5cc4dd3b57de622436403000db546",
  "specDigest": "1f261424bb08df80ebdb5bb40055d43708942fce031e213d5b483306c8799627",
  "tasksDigest": "2ec431ee2b1665b86198dcbf13346853aafe8aed5941ecbe467b43461e457401",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
