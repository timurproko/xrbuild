# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Settings exposes one App tab only for a valid non-empty declaration. A library also named App has a distinct tab and selection.
- Idle edits persist per app; managed live edits stay run-scoped, survive a panel reload, and are discarded on Stop without changing Render.
- App code reads launch, deployed or default values and subscribes to changes through the runtime. No declaration means no App polling.
- Embedded packages freeze their saved values. Headset and other published-page packages keep the release values until the app is re-published.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "app-settings-tab",
  "sourcePr": 221,
  "archive": "openspec/changes/archive/2026-12-15-app-settings-tab/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-15-app-settings-tab/acceptance.md",
  "finalizedDate": "2026-12-15",
  "specBaseSha": "390868630bfb0ffa63404d12d2180ee6b15bb5ba",
  "acceptanceScenarios": [
    "Settings exposes one App tab only for a valid non-empty declaration. A library also named App has a distinct tab and selection.",
    "Idle edits persist per app; managed live edits stay run-scoped, survive a panel reload, and are discarded on Stop without changing Render.",
    "App code reads launch, deployed or default values and subscribes to changes through the runtime. No declaration means no App polling.",
    "Embedded packages freeze their saved values. Headset and other published-page packages keep the release values until the app is re-published."
  ],
  "archiveDigest": "2a3965355f030e2f8f1b310d2f119bcb950bd796af3b54becbb002211fea3532",
  "specDigest": "84c7f6d6027d5d4142aed52e7bb9352e9d7ef471d62df59926bb58ab55402fbc",
  "tasksDigest": "1fa686ce34d62072e941f1ec19e10ce16ed6f4ce3b73f8613096b2c5a24025de",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
