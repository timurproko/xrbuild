# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Jobs, Logs, Debug and any contributed console tab sit on the left of the status bar, right after More.
- The Rebuild and Update chips and the Rebuilding, Updating, Exporting and Reloading labels end at the bar's right edge.
- More lists Rebuild all, then a separator, then a ticked checkbox for each console tab on a fresh browser.
- Unticking a tab's checkbox removes it from the bar and leaves More open; ticking it again puts the tab back in its saved place.
- A hidden tab stays hidden after a reload and on every panel page in the same browser.
- Hiding the tab the open drawer shows closes the drawer; hiding another tab leaves the drawer open on its own view.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "status-bar-tab-toggles",
  "sourcePr": 507,
  "archive": "openspec/changes/archive/2026-12-24-status-bar-tab-toggles/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-status-bar-tab-toggles/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "139d094e63fda7e7a53b3a92b3c5de4019d1b339",
  "acceptanceScenarios": [
    "Jobs, Logs, Debug and any contributed console tab sit on the left of the status bar, right after More.",
    "The Rebuild and Update chips and the Rebuilding, Updating, Exporting and Reloading labels end at the bar's right edge.",
    "More lists Rebuild all, then a separator, then a ticked checkbox for each console tab on a fresh browser.",
    "Unticking a tab's checkbox removes it from the bar and leaves More open; ticking it again puts the tab back in its saved place.",
    "A hidden tab stays hidden after a reload and on every panel page in the same browser.",
    "Hiding the tab the open drawer shows closes the drawer; hiding another tab leaves the drawer open on its own view."
  ],
  "archiveDigest": "e79d6bba5e72a9b544053b07f9b627446293db7a79578252ae9e9be8a936b71b",
  "specDigest": "9dc7e9b131b4b210f224d2c86d37d3eedcfc807bf0927c2989f0b579f8831a69",
  "tasksDigest": "1fe7690ea9321e8e8de7ea6b8561d5ef0c9989abd8e3717d240a56ff646f35a4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
