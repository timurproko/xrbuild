# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Dialogs show concise human-readable errors while logs retain technical diagnostics.
- Running messages show setting names and values through a shared formatter.
- Test dividers avoid selected and hovered rows.
- Results retain accepted answers in one JSON report followed by files.
- The selected case is revealed on entry and return without interrupting scrolling.
- Prerequisites rows use even heights and balanced outer spacing.
- The selected step label aligns left in the running dialog.
- Secondary descriptions are removed while actionable prerequisites remain.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "simplify-debug-tests",
  "sourcePr": 804,
  "archive": "openspec/changes/archive/2027-01-01-simplify-debug-tests/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-simplify-debug-tests/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "bb1a3fcfdb5ac5224dd84a2607bce7997ec84fcc",
  "acceptanceScenarios": [
    "Dialogs show concise human-readable errors while logs retain technical diagnostics.",
    "Running messages show setting names and values through a shared formatter.",
    "Test dividers avoid selected and hovered rows.",
    "Results retain accepted answers in one JSON report followed by files.",
    "The selected case is revealed on entry and return without interrupting scrolling.",
    "Prerequisites rows use even heights and balanced outer spacing.",
    "The selected step label aligns left in the running dialog.",
    "Secondary descriptions are removed while actionable prerequisites remain."
  ],
  "archiveDigest": "661477474db238521bffad356be5c8890c707302cdd43530e4e859bd2f18a83b",
  "specDigest": "f17aa376d9d006d3af7ac770fd27e460c85cc7af3a97425f898a5cb1395347f4",
  "tasksDigest": "01f43347e5468722ad49d41c7bf9a5b59e765b11d84f43fd8f00fc46bd2980c4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
