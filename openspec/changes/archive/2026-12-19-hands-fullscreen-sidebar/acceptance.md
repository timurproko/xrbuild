# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- In Hands fullscreen the side panel is hidden on every entry and the sidebar button sits at the top right of the view.
- The sidebar button docks the side panel at the right edge beside the view and hides it again.
- Settings and menus in the side panel work without leaving fullscreen.
- Outside fullscreen the Hands page is unchanged and shows no sidebar button.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hands-fullscreen-sidebar",
  "sourcePr": 261,
  "archive": "openspec/changes/archive/2026-12-19-hands-fullscreen-sidebar/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-hands-fullscreen-sidebar/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "4507ef0a3df31fa9598c4e5720e36bf24117eb05",
  "acceptanceScenarios": [
    "In Hands fullscreen the side panel is hidden on every entry and the sidebar button sits at the top right of the view.",
    "The sidebar button docks the side panel at the right edge beside the view and hides it again.",
    "Settings and menus in the side panel work without leaving fullscreen.",
    "Outside fullscreen the Hands page is unchanged and shows no sidebar button."
  ],
  "archiveDigest": "acef0ec45dac2f7d19687138901802ed0f5f95ff7203d121acdf896d51b876c0",
  "specDigest": "16a75a7eb9c79d2eb78845aa6277a4259e0b70f1bc11afac8e5f2db72a9d61c9",
  "tasksDigest": "cf6362fb66683d9bc46c8c6c1785e721d8f3712295ac19c04c271a6afd538a69",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
