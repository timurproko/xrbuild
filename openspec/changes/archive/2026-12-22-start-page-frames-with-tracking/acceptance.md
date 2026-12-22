# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With the switch on at launch and a hand input selected, the host drives page frames and follows a starved input's tracking passes.
- A starved scene paints 46 to 48 fps with tracking at 49 to 55 Hz where the default build painted 13 to 20 fps.
- Switch-off and no-hand-input runs keep the browser timer and paint 60 fps as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "start-page-frames-with-tracking",
  "sourcePr": 389,
  "archive": "openspec/changes/archive/2026-12-22-start-page-frames-with-tracking/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-start-page-frames-with-tracking/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "df4f7a43020fbcff33a7b73d8be6590555bc324d",
  "acceptanceScenarios": [
    "With the switch on at launch and a hand input selected, the host drives page frames and follows a starved input's tracking passes.",
    "A starved scene paints 46 to 48 fps with tracking at 49 to 55 Hz where the default build painted 13 to 20 fps.",
    "Switch-off and no-hand-input runs keep the browser timer and paint 60 fps as before."
  ],
  "archiveDigest": "f287d13e99fc0acb7f201b3b8e2ae71f94334803a3088e5fa07d55f5987c9aeb",
  "specDigest": "2f06fca4cba740f520506887b6c2eb6315fb9cb4362faf90fa237d60097db755",
  "tasksDigest": "edb84947791169cd06ad5de4ead16750d198358625d2a06152612bf2bc4a0fd0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
