# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Headset Run uses the pinned immersive development runtime on the selected Quest and has no flat browser fallback.
- The first usable immersive draw, not Android activity startup, moves Headset Run to Running.
- An in-place Dev server update keeps the existing session; a full reload requests fresh immersive entry.
- The headset PC capture records startup, reload and Stop over cable and Wi-Fi with a disposable project.
- Physical visibility, consent-free entry after setup and compositor behavior still need a device check after merge.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-immersive-dev-run",
  "sourcePr": 579,
  "archive": "openspec/changes/archive/2026-12-26-headset-immersive-dev-run/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-26-headset-immersive-dev-run/acceptance.md",
  "finalizedDate": "2026-12-26",
  "specBaseSha": "1b22ed1a1cd441cfe0acd437646dfd26a634de11",
  "acceptanceScenarios": [
    "Headset Run uses the pinned immersive development runtime on the selected Quest and has no flat browser fallback.",
    "The first usable immersive draw, not Android activity startup, moves Headset Run to Running.",
    "An in-place Dev server update keeps the existing session; a full reload requests fresh immersive entry.",
    "The headset PC capture records startup, reload and Stop over cable and Wi-Fi with a disposable project.",
    "Physical visibility, consent-free entry after setup and compositor behavior still need a device check after merge."
  ],
  "archiveDigest": "8bea1bb59f26eb40489fdab2b2ff7965a189766c5185ebcf5822c07759615f96",
  "specDigest": "336e00a1642c64307749f89385564c00e07b25130903bae0cb3ac8fe3a99a9f2",
  "tasksDigest": "320ce98d806a8871dd0c02af8ffb58755659dc69986b0248b8752fcedef4dc08",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
