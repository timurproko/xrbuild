# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The FPS card names itself in the card library, so apps built with an older runtime show it too.
- Tracking, fps matches the header badge reading: green from 45, amber below, an en dash with hands off.
- Both header badges read fps with their icons on Apps and Hands.
- Debug documentation and the OpenSpec specs describe the FPS card and the fps badges.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fps-widget-tracking",
  "sourcePr": 396,
  "archive": "openspec/changes/archive/2026-12-22-fps-widget-tracking/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-fps-widget-tracking/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "549dad34dbdf53c7494b7aa7e615271e7460e93e",
  "acceptanceScenarios": [
    "The FPS card names itself in the card library, so apps built with an older runtime show it too.",
    "Tracking, fps matches the header badge reading: green from 45, amber below, an en dash with hands off.",
    "Both header badges read fps with their icons on Apps and Hands.",
    "Debug documentation and the OpenSpec specs describe the FPS card and the fps badges."
  ],
  "archiveDigest": "86f8e63cde48f382881631f69db568f01f4c3508ee0d4fad34652ccf54e5f188",
  "specDigest": "9d40e9280799a9566d2dd50b38397c8ffc3c2b0c0908e1bb2cd0d1c080c8ecd7",
  "tasksDigest": "40d65ef69b763d210e0d33f1aadf352c2c620f1a73500c7d8c9f9d4a54a0835e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
