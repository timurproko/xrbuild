# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A 53.3 MB download reported per chunk shows as one download line that ends at 100% in the setup dialog and the Jobs drawer.
- A package step closed by its item count keeps one packages line, while a self-check keeps one line per module.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "setup-progress-one-line",
  "sourcePr": 311,
  "archive": "openspec/changes/archive/2026-12-20-setup-progress-one-line/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-setup-progress-one-line/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "fd19d4051f9a89310b56a8ffe92b8c3068e1c292",
  "acceptanceScenarios": [
    "A 53.3 MB download reported per chunk shows as one download line that ends at 100% in the setup dialog and the Jobs drawer.",
    "A package step closed by its item count keeps one packages line, while a self-check keeps one line per module."
  ],
  "archiveDigest": "703b7e757e7422a19f198dd9f7c93affac567ccf3b50c5a5357ef0773e840cc9",
  "specDigest": "84b640eaafc243d75d5173a60159011b3ce8f4f72264c144a5bf4a9877d02120",
  "tasksDigest": "f5ec125513bb986218cdf11b88236535f6835dccdfcce2b25dcd866b78c5578a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
