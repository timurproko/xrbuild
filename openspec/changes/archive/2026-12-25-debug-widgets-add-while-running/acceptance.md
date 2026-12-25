# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- While an app runs, every Widgets row shows its grip and outlined tile, as while stopped.
- A Widgets row clicked or dragged while an app runs adds its widget to the board at once.
- Saving the board into a preset the running app shows gives the app the added widget, with no restart.
- The Widgets list keeps the same groups and rows whether or not an app runs.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-widgets-add-while-running",
  "sourcePr": 540,
  "archive": "openspec/changes/archive/2026-12-25-debug-widgets-add-while-running/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-debug-widgets-add-while-running/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "d5d13937944ba54eb1cec1e5a3b4ed7b1582ab07",
  "acceptanceScenarios": [
    "While an app runs, every Widgets row shows its grip and outlined tile, as while stopped.",
    "A Widgets row clicked or dragged while an app runs adds its widget to the board at once.",
    "Saving the board into a preset the running app shows gives the app the added widget, with no restart.",
    "The Widgets list keeps the same groups and rows whether or not an app runs."
  ],
  "archiveDigest": "245b462ae2737514ebeebf3f2bf98f212cd5c8776f4fca2d647e5d052611c797",
  "specDigest": "4d63cc31eebe1722dd88c2bd01ea8a38baf029a02037fde69348d63ca8bb6b83",
  "tasksDigest": "518571ce4859eeda42b7dcbee3e4c5ca5d0e10430e27ba4a594c2225889b24ce",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
