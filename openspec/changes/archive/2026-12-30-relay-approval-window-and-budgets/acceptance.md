# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A new installed app registering within 24 hours of a build with AI on is approved without Allow, and waits once the window ended or Stop now was chosen.
- An app past its device cap waits, and Allow on it is refused until a device is revoked or the cap is raised.
- A device or an app that used its monthly tokens is refused with a message naming the budget, and counts start again in a new month.
- Settings > Agents shows New devices, Devices per app and both monthly budgets as labelled editable settings.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "relay-approval-window-and-budgets",
  "sourcePr": 705,
  "archive": "openspec/changes/archive/2026-12-30-relay-approval-window-and-budgets/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-relay-approval-window-and-budgets/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "14c9c1e0faab10edda6b5ff659f3d92ad48211bd",
  "acceptanceScenarios": [
    "A new installed app registering within 24 hours of a build with AI on is approved without Allow, and waits once the window ended or Stop now was chosen.",
    "An app past its device cap waits, and Allow on it is refused until a device is revoked or the cap is raised.",
    "A device or an app that used its monthly tokens is refused with a message naming the budget, and counts start again in a new month.",
    "Settings > Agents shows New devices, Devices per app and both monthly budgets as labelled editable settings."
  ],
  "archiveDigest": "5f21d337c12d2cff4d8791d1322a0007ec11be0f23ba5c68eced4004742d00d9",
  "specDigest": "864fbb2d52dda27b5f591a6c249467f2ffac0e3c8f5af8b1c90ffbb84a3e8ad1",
  "tasksDigest": "e6857a441bb36ece348f612ea7b3e57eaffe64422ebb336b53ae2c8f0adbb8d9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
