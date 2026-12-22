# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- After a Theme choice on Settings, a new plugin inventory leaves keyboard focus on the redrawn Theme button.
- Focus given back after a Settings page redraw stays inside the Settings module that had it.
- The app's Settings and App cards keep focus through their redraws as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "settings-page-keeps-focus",
  "sourcePr": 367,
  "archive": "openspec/changes/archive/2026-12-22-settings-page-keeps-focus/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-settings-page-keeps-focus/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "dde972e4d070f6afe36f179a24f33527475aab6a",
  "acceptanceScenarios": [
    "After a Theme choice on Settings, a new plugin inventory leaves keyboard focus on the redrawn Theme button.",
    "Focus given back after a Settings page redraw stays inside the Settings module that had it.",
    "The app's Settings and App cards keep focus through their redraws as before."
  ],
  "archiveDigest": "a4368cda63d1358573338ca5ac2be9da3f5956faccef68b9c43f308986a9f985",
  "specDigest": "41d3398d5e3159fdc68127b2f381de11f84d6db01082d8ba4d3846ce6ed86832",
  "tasksDigest": "f05e58545652b758f3540a11652569e3623f488aea39b3f7b30510e228e2737f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
