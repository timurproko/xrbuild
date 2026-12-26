# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Stale parts rebuild in the background while nothing runs; what has finished is current when the person presses Run, Build or Publish, and normal preparation still covers the rest.
- A person's job or non-passive request stops background work first and is not refused or delayed by it; passive requests leave it alone and Cancel in Jobs holds its job.
- A failed build, a successful build that leaves its piece stale and a build cancelled in Jobs are not repeated until a file they depend on changes; a build that only yielded to a person is tried again at the next check.
- A background rebuild adds no label, dialog or locked control, and appears only in Jobs and Logs.
- Edited core copies are left as they are with one log line, and background rebuilds can be switched off.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "background-rebuilds",
  "sourcePr": 575,
  "archive": "openspec/changes/archive/2026-12-26-background-rebuilds/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-26-background-rebuilds/acceptance.md",
  "finalizedDate": "2026-12-26",
  "specBaseSha": "5aa76fb05bbae87847ff5b4469a3a64c02e9ea98",
  "acceptanceScenarios": [
    "Stale parts rebuild in the background while nothing runs; what has finished is current when the person presses Run, Build or Publish, and normal preparation still covers the rest.",
    "A person's job or non-passive request stops background work first and is not refused or delayed by it; passive requests leave it alone and Cancel in Jobs holds its job.",
    "A failed build, a successful build that leaves its piece stale and a build cancelled in Jobs are not repeated until a file they depend on changes; a build that only yielded to a person is tried again at the next check.",
    "A background rebuild adds no label, dialog or locked control, and appears only in Jobs and Logs.",
    "Edited core copies are left as they are with one log line, and background rebuilds can be switched off."
  ],
  "archiveDigest": "1e5da4936488835fd1997a6cb5110a618ce975f5be40da89858a7eb58ef89f3e",
  "specDigest": "7ae12292803ae45dac865167979b9947ac0a4c4df006e50a5cf01cc067c4529e",
  "tasksDigest": "d24aad45f816ae75d349ac6e111cccda1b554b503329537fded72ab68fb5b460",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
