# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The selected app retains its Debug card across workflow tabs, stopped runs, None selections and unavailable modules.
- A right-aligned accessible dropdown replaces the Develop control without a visible Profile label or Open Debug link.
- Profile choices persist per app, deleted choices fall back to Default, and running overlay snapshots stay unchanged.
- Debug cards connect only to the selected app's running host and disconnect when off or another app is selected.
- Widget headers omit repeated source subtitles while the Debug library retains its source grouping.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "permanent-app-debug-panel",
  "sourcePr": 88,
  "archive": "openspec/changes/archive/2026-11-29-permanent-app-debug-panel/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-29-permanent-app-debug-panel/acceptance.md",
  "finalizedDate": "2026-11-29",
  "specBaseSha": "32b4b44f164023e148835ac9ce0de32be1281062",
  "acceptanceScenarios": [
    "The selected app retains its Debug card across workflow tabs, stopped runs, None selections and unavailable modules.",
    "A right-aligned accessible dropdown replaces the Develop control without a visible Profile label or Open Debug link.",
    "Profile choices persist per app, deleted choices fall back to Default, and running overlay snapshots stay unchanged.",
    "Debug cards connect only to the selected app's running host and disconnect when off or another app is selected.",
    "Widget headers omit repeated source subtitles while the Debug library retains its source grouping."
  ],
  "archiveDigest": "a2e98ceea132f29a0ddf29330e95f438fdd96a53f2c0e86a63e0f64dfdd2e18e",
  "specDigest": "db8319d69cc8e2e2914047b3647a98005ccd5b28e3a234d1a00264876bc2ce98",
  "tasksDigest": "c1669cd4cff4e8ade52c742a28a163c9e580359f686c2c09b26ba887b174c7b0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
