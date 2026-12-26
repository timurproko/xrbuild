# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Stale parts rebuild in the background while nothing runs, and the person finds them current when they press Run, Build or Publish.
- Starting an app, a job or any request stops background work first and is not refused or delayed by it.
- A failed, still-stale or person-cancelled background build is not repeated until a file it depends on changes.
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
  "specBaseSha": "91934d6a48b3b6c3d7dece94f9d99b10fa75dbe4",
  "acceptanceScenarios": [
    "Stale parts rebuild in the background while nothing runs, and the person finds them current when they press Run, Build or Publish.",
    "Starting an app, a job or any request stops background work first and is not refused or delayed by it.",
    "A failed, still-stale or person-cancelled background build is not repeated until a file it depends on changes.",
    "A background rebuild adds no label, dialog or locked control, and appears only in Jobs and Logs.",
    "Edited core copies are left as they are with one log line, and background rebuilds can be switched off."
  ],
  "archiveDigest": "d8422a01268ad026963f92b1e9ae4c7b12ec3d7466e013463485484557f60673",
  "specDigest": "df17599fb8efb17975d5a82ddeb1de48fb3492bd20168994e10b67c51419b3a8",
  "tasksDigest": "d24aad45f816ae75d349ac6e111cccda1b554b503329537fded72ab68fb5b460",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
