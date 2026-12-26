# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A stylesheet saved with a script while a dialog is open is not swapped until the page swaps, and the swapped page has the newest of both.
- A stylesheet saved while an Update runs waits for the Update to end and comes in with the page swap.
- A page that leaves while a large file is sent leaves no file open in the panel.
- An unchanged app checked while the panel is short of file handles is not reported as needing Rebuild.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "panel-steady-through-update",
  "sourcePr": 578,
  "archive": "openspec/changes/archive/2026-12-26-panel-steady-through-update/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-26-panel-steady-through-update/acceptance.md",
  "finalizedDate": "2026-12-26",
  "specBaseSha": "91934d6a48b3b6c3d7dece94f9d99b10fa75dbe4",
  "acceptanceScenarios": [
    "A stylesheet saved with a script while a dialog is open is not swapped until the page swaps, and the swapped page has the newest of both.",
    "A stylesheet saved while an Update runs waits for the Update to end and comes in with the page swap.",
    "A page that leaves while a large file is sent leaves no file open in the panel.",
    "An unchanged app checked while the panel is short of file handles is not reported as needing Rebuild."
  ],
  "archiveDigest": "2a50003ab9e12445aa0af41386a77f225648307a2be1f8a4d580de750413ded9",
  "specDigest": "88f4a8ce5b974ba55958030ab6d56c9cd73f12b122f60e078d1d01eea25484dd",
  "tasksDigest": "d5a3611aeeff280709c25bea152d81468a62a52a8c5624abead7981569ca8514",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
