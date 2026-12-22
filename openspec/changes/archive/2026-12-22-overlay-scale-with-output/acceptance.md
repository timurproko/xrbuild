# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- On an output 2160 pixels high the overlay's toolbar and widget cards draw at twice their 1080p size, with the same cards per row.
- On an output 2160 pixels high, choosing Large makes the toolbar 2.5 times its Medium size at 1080p.
- On a woven 4K display the toolbar takes clicks where both eyes show it, and the cursor is drawn above a widget card in each eye.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "overlay-scale-with-output",
  "sourcePr": 388,
  "archive": "openspec/changes/archive/2026-12-22-overlay-scale-with-output/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-overlay-scale-with-output/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "bc165916605eae5ed1274c1eb74f835fc1129a83",
  "acceptanceScenarios": [
    "On an output 2160 pixels high the overlay's toolbar and widget cards draw at twice their 1080p size, with the same cards per row.",
    "On an output 2160 pixels high, choosing Large makes the toolbar 2.5 times its Medium size at 1080p.",
    "On a woven 4K display the toolbar takes clicks where both eyes show it, and the cursor is drawn above a widget card in each eye."
  ],
  "archiveDigest": "920c6c346c4beb222a0f3a9a2c6b4cab4ec7c5c1ead829db43f9c7b152aabc81",
  "specDigest": "2042ba8451e99340a8bac0d8c62a70bfeea2c2cc992979ba500287698f98f723",
  "tasksDigest": "3ef7b4b24090d9d985f019ab5ae90c24627bb066513d5c133ca3b02640ada272",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
