# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Supported apps retain their Debug card across workflow tabs, stopped runs and None selections; unavailable Debug blocks stay hidden without suppressing run warnings.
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
    "Supported apps retain their Debug card across workflow tabs, stopped runs and None selections; unavailable Debug blocks stay hidden without suppressing run warnings.",
    "A right-aligned accessible dropdown replaces the Develop control without a visible Profile label or Open Debug link.",
    "Profile choices persist per app, deleted choices fall back to Default, and running overlay snapshots stay unchanged.",
    "Debug cards connect only to the selected app's running host and disconnect when off or another app is selected.",
    "Widget headers omit repeated source subtitles while the Debug library retains its source grouping."
  ],
  "archiveDigest": "c09eb67e783edece0866cad482781f063be8b95fe51420cf0e6a6bcd1bb0832d",
  "specDigest": "5fa21b86035ca584be974b0d781d79818ca05fe97196370b090e347f3f66f78a",
  "tasksDigest": "68b5d4d8f7d83b1d1a9f2e66d04c798b4267cdb322150ec15e13c448e305ecf9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
