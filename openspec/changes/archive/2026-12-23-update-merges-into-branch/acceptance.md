# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A branch with its own commits and uncommitted work receives the fetched default and keeps its name and work.
- A same-line clash holds the branch quietly and names the files in Logs and the Update tooltip.
- An interrupted merge write is finished by the next Update.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "update-merges-into-branch",
  "sourcePr": 442,
  "archive": "openspec/changes/archive/2026-12-23-update-merges-into-branch/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-update-merges-into-branch/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "daf275aeed2f107bf22b5e014d665f2f87e06846",
  "acceptanceScenarios": [
    "A branch with its own commits and uncommitted work receives the fetched default and keeps its name and work.",
    "A same-line clash holds the branch quietly and names the files in Logs and the Update tooltip.",
    "An interrupted merge write is finished by the next Update."
  ],
  "archiveDigest": "6d2265de3e683bddb02a2d709c799c9f9825cca1c18239319c29728e922e8f6b",
  "specDigest": "5c148331702920e877d505a131d944d98a258c225ed99127ad952920ddbaa350",
  "tasksDigest": "6ce4d53e69a636991e29b7b1fb192f659a7476f90a8eabeddc00cd12851c644e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
