# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- An open page whose panel stops shows Session closed with the power icon, the panel address, Close and Reload, and no spinner.
- One failed status read that the confirming read answers shows no Session closed dialog.
- While closed the status bar shows only a muted Session closed item, which opens the dialog again after Close.
- The page reloads by itself once the panel answers again on the same address; a preparation that answers first is followed.
- Restart that reaches neither the panel nor a preparation shows Session closed instead of Restart failed.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "panel-session-closed",
  "sourcePr": 171,
  "archive": "openspec/changes/archive/2026-12-09-panel-session-closed/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-panel-session-closed/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "6a8b9ff4152dc872f64e2edc3e53eded1d472a42",
  "acceptanceScenarios": [
    "An open page whose panel stops shows Session closed with the power icon, the panel address, Close and Reload, and no spinner.",
    "One failed status read that the confirming read answers shows no Session closed dialog.",
    "While closed the status bar shows only a muted Session closed item, which opens the dialog again after Close.",
    "The page reloads by itself once the panel answers again on the same address; a preparation that answers first is followed.",
    "Restart that reaches neither the panel nor a preparation shows Session closed instead of Restart failed."
  ],
  "archiveDigest": "75d367453c74dceeb7818350d0521b890cfd4d6201f0a737967228dd06ce1712",
  "specDigest": "2214583a02a5f20ae2432143d6ce232f4417e08c7ac70446157a455eef428d80",
  "tasksDigest": "6d3d08de1b6e644ed1ff61311ebcb83c83addbcc2ddb2cadc2e0f067629e491f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
