# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Supported apps retain their Debug card across workflow tabs, stopped runs and None selections; unavailable Debug blocks stay hidden without suppressing run warnings.
- A right-aligned accessible dropdown replaces the Develop control without a tooltip, visible Profile label or Open Debug link.
- Profile choices persist per app, deleted choices fall back to Default, and running overlay snapshots stay unchanged.
- Debug cards connect only to the selected app's running host and disconnect when off or another app is selected.
- Widget headers omit repeated source subtitles while the Debug library retains its source grouping.
- App and Debug pages use the same responsive grid, gap and preset order, fitting wide and narrow containers without app-page editing controls.
- Idle widgets keep empty layouts without repeated no-app-running notes, while actionable source diagnostics remain visible.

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
    "A right-aligned accessible dropdown replaces the Develop control without a tooltip, visible Profile label or Open Debug link.",
    "Profile choices persist per app, deleted choices fall back to Default, and running overlay snapshots stay unchanged.",
    "Debug cards connect only to the selected app's running host and disconnect when off or another app is selected.",
    "Widget headers omit repeated source subtitles while the Debug library retains its source grouping.",
    "App and Debug pages use the same responsive grid, gap and preset order, fitting wide and narrow containers without app-page editing controls.",
    "Idle widgets keep empty layouts without repeated no-app-running notes, while actionable source diagnostics remain visible."
  ],
  "archiveDigest": "b09a51ccbc7301642f42774537631c4cd934769f4d669fc5eb6fffacf98008d3",
  "specDigest": "05e80a8a8f6312e17ffd46f7ab40d52688b4f1f666157124b916c9d52ac83381",
  "tasksDigest": "5d882454fe0dc5cde4a5865ea219a0b4152988a0ba060a623bbaa87882a9565c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
