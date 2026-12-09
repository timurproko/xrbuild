# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A failed development preparation can be closed, and its log reopened from the failed card.
- Changing a plugin setting that reloads plugin services shows a spinner until it applies, and Run started meanwhile waits.
- A running app's loading screen shows the same version as the Build tab.
- The status bar always starts with a vertical-dots More menu offering Rebuild all.
- Clicking Publish disables it with a spinner at once, and checking never renames the button.
- A fresh workspace lists Azure disabled with no Azure publisher; enabling the plugin alone adds it.
- A leftover library named with the build-tool marker fails the build with a message saying to rename or remove it.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "panel-polish-and-station-fixes",
  "sourcePr": 169,
  "archive": "openspec/changes/archive/2026-12-09-panel-polish-and-station-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-panel-polish-and-station-fixes/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "60419b80cd49be231504830b5a7d6834c465bf92",
  "acceptanceScenarios": [
    "A failed development preparation can be closed, and its log reopened from the failed card.",
    "Changing a plugin setting that reloads plugin services shows a spinner until it applies, and Run started meanwhile waits.",
    "A running app's loading screen shows the same version as the Build tab.",
    "The status bar always starts with a vertical-dots More menu offering Rebuild all.",
    "Clicking Publish disables it with a spinner at once, and checking never renames the button.",
    "A fresh workspace lists Azure disabled with no Azure publisher; enabling the plugin alone adds it.",
    "A leftover library named with the build-tool marker fails the build with a message saying to rename or remove it."
  ],
  "archiveDigest": "d7157a6a587659e121416bdc9e36097ba3bfcdcf9b10fa0c029d722b1f0a795e",
  "specDigest": "d8b00030ca652148a9610a456ddd13eb6e2b4deab74ef7c48ce95e86c46e861d",
  "tasksDigest": "914d9734fc904dc49b5fa68d5feda7ca63d81d0d0b352359fdcb6f9ab89461af",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
