# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An Apps page whose first project read started a status refresh that ended before its event stream connected shows the refreshed status once it connects.
- An Apps page whose publication statuses did not change before it connected opens its event stream without reading the project list again.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "publication-status-before-connect",
  "sourcePr": 398,
  "archive": "openspec/changes/archive/2026-12-22-publication-status-before-connect/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-publication-status-before-connect/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "a4d94c5d285bb2969cd0e143c34294f7b34fdae8",
  "acceptanceScenarios": [
    "An Apps page whose first project read started a status refresh that ended before its event stream connected shows the refreshed status once it connects.",
    "An Apps page whose publication statuses did not change before it connected opens its event stream without reading the project list again."
  ],
  "archiveDigest": "3b7bbbab1bd17c0af0e5417c8c50cc7e7eac2d403efd4817dec1992849c6ea7b",
  "specDigest": "ace24c688d8beef5d571f7d118c9383f951b585d18a22c695e1391314666ef7a",
  "tasksDigest": "5deb34c46d74e7542e436390ae1ebce431f7d19ffcc632ebf2b03e0cb5de5be3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
