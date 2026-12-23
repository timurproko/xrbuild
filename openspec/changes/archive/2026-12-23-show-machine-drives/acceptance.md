# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- On a PC with fixed drives C: and D:, the Machine card lists a C: and a D: meter under VRAM, each reading used / total space.
- Drive bars are neutral grey, and the Machine history graph traces only CPU, GPU, RAM and VRAM.
- Each volume is listed once under its own letter; a subst or other alias letter, such as P: for D:, has no row.
- Removable, optical, network and unreadable drives have no row on the Machine card.
- When the app stops, the drive rows stay in place with -- until the next sample arrives.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "show-machine-drives",
  "sourcePr": 457,
  "archive": "openspec/changes/archive/2026-12-23-show-machine-drives/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-show-machine-drives/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "63641cee5a2b589e9344c57c10eab1d815b56adf",
  "acceptanceScenarios": [
    "On a PC with fixed drives C: and D:, the Machine card lists a C: and a D: meter under VRAM, each reading used / total space.",
    "Drive bars are neutral grey, and the Machine history graph traces only CPU, GPU, RAM and VRAM.",
    "Each volume is listed once under its own letter; a subst or other alias letter, such as P: for D:, has no row.",
    "Removable, optical, network and unreadable drives have no row on the Machine card.",
    "When the app stops, the drive rows stay in place with -- until the next sample arrives."
  ],
  "archiveDigest": "0a907fc30a7c83a0b6f770cae6cb8d6ce2a8da41f99e0eb95ea3fbac8e425004",
  "specDigest": "1595c60f6cf9295f9a3a03f1b889790e9888dde0497159b4c0d1be5160d39651",
  "tasksDigest": "c4f240aaf798bfc1e3c07055e934d495452b418eedb86af95a968add1023a3f8",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
