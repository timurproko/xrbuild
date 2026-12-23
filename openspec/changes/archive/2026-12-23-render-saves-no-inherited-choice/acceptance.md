# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Picking Half, FXAA, 100%, Full or Off after another value removes the saved Ambient Occlusion, Anti-aliasing, Render scale, Eye width or Resolution choice.
- A field set in the app's own app.json counts that value as inherited, so picking it again saves nothing for the field.
- With a Quality preset saved, picking the preset's value for a field leaves only the preset saved, and Quality shows that preset.
- A field the app gives no value for while idle still saves the value picked, and Default still clears it.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "render-saves-no-inherited-choice",
  "sourcePr": 433,
  "archive": "openspec/changes/archive/2026-12-23-render-saves-no-inherited-choice/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-render-saves-no-inherited-choice/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "9c41feece1b9f33eb3f05a6a85f31e7d72ab59b7",
  "acceptanceScenarios": [
    "Picking Half, FXAA, 100%, Full or Off after another value removes the saved Ambient Occlusion, Anti-aliasing, Render scale, Eye width or Resolution choice.",
    "A field set in the app's own app.json counts that value as inherited, so picking it again saves nothing for the field.",
    "With a Quality preset saved, picking the preset's value for a field leaves only the preset saved, and Quality shows that preset.",
    "A field the app gives no value for while idle still saves the value picked, and Default still clears it."
  ],
  "archiveDigest": "1e14e37987d04c0eb3aa3e7c5ecf5952f85f3c454287b45752f077435b8bef17",
  "specDigest": "4fb156c012b5289d0953813c935c63a30ada4a5f3c2f289726e56f4ca171903e",
  "tasksDigest": "829db111be96498a6455482a0f07529872a6af5934de37d4b9327c134308ee35",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
