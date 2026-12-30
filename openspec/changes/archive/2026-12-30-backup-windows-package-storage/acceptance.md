# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A Windows package moves unowned data into one dated backup before starting with a fresh cache and logs.
- A failed move rolls back without replacing files, and a restart reconciles a recorded interruption.
- Complete matching ownership, legacy package layouts, panel overrides and standalone Host retain their behavior.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "backup-windows-package-storage",
  "sourcePr": 691,
  "archive": "openspec/changes/archive/2026-12-30-backup-windows-package-storage/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-backup-windows-package-storage/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "64fdc99368080d2ae9a816872ba96df74e1b276e",
  "acceptanceScenarios": [
    "A Windows package moves unowned data into one dated backup before starting with a fresh cache and logs.",
    "A failed move rolls back without replacing files, and a restart reconciles a recorded interruption.",
    "Complete matching ownership, legacy package layouts, panel overrides and standalone Host retain their behavior."
  ],
  "archiveDigest": "07d1d40402c2121218abd0f5dfe779e86cc8bc4312ddc2debebe6c36fa9e61ef",
  "specDigest": "210fceb461d93e26de126768f4e1e82f3b31dbe4b1d8b92c42ef86aa6f5f1694",
  "tasksDigest": "869a6017fda5f98acb28524415847d279a5e3be7073718432c3476f191e725cb",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
