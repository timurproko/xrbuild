# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A binding menu opened during the first Custom save stays on the same input after the saved project catalogue redraws Controllers.
- The highlighted action can be chosen without reopening its menu, and both choices appear on the Custom schema after reload.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-controller-binding-menu-open",
  "sourcePr": 297,
  "archive": "openspec/changes/archive/2026-12-20-keep-controller-binding-menu-open/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-keep-controller-binding-menu-open/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "753001ad1919446a4adb16f507470da1477de78a",
  "acceptanceScenarios": [
    "A binding menu opened during the first Custom save stays on the same input after the saved project catalogue redraws Controllers.",
    "The highlighted action can be chosen without reopening its menu, and both choices appear on the Custom schema after reload."
  ],
  "archiveDigest": "7b8f8b1325cdd6746c402c11b6cf23c3ff552177a95ec5d845c0f74cdfcd5ee4",
  "specDigest": "45316c8d3f8997bb9c59d46c8f9e74fd6648ca0e3e897a81b7d7d54f9a7a324c",
  "tasksDigest": "aa063533b7ac805d9581793e54a504daddba39990dd652f420199da641a12d79",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
