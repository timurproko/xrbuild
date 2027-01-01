# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- After an Update, the new page shows the apps and settings the page before knew while the new panel's reads run.
- After an Update, Output and Input on the new page show the values the page before knew, disabled and saying Refreshing, until the new panel answers.
- Between an Update and its restart, a plugin change notice reads no plugins, run settings, Debug presets or navigation from the old panel.
- When an Update's restart waits for a running app or fails, change notices read the apps, plugins and run settings from the panel again.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "finish-update-page-handover",
  "sourcePr": 864,
  "archive": "openspec/changes/archive/2027-01-01-finish-update-page-handover/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-finish-update-page-handover/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "2cc2ee28f1176c549b677b7ed58988f1a26bc038",
  "acceptanceScenarios": [
    "After an Update, the new page shows the apps and settings the page before knew while the new panel's reads run.",
    "After an Update, Output and Input on the new page show the values the page before knew, disabled and saying Refreshing, until the new panel answers.",
    "Between an Update and its restart, a plugin change notice reads no plugins, run settings, Debug presets or navigation from the old panel.",
    "When an Update's restart waits for a running app or fails, change notices read the apps, plugins and run settings from the panel again."
  ],
  "archiveDigest": "af457e7d45053b7019a2550f9d171ce14a264e68af6113fc44e39bb2101a240c",
  "specDigest": "5521b2de54f9a20d23b01887200828081ad2af6608d03aa13b98934b79a22b68",
  "tasksDigest": "ea393f4ac870be032549fb0a700dcdd6d29a8d0a5d3a2a3e193794a6ba9b3d84",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
