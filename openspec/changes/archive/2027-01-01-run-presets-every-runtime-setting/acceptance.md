# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Switching Debug > Overlay or Close button on Desktop shows Custom in the Run presets menu.
- Save preset keeps Overlay and Close button, and choosing the preset brings them back for the next Run and Build.
- Reset to defaults returns Overlay and Close button to the app's own values.
- A preset saved before this change still applies and matches, with the app's own Overlay and Close button.
- Choosing a preset saved with another screen shows that screen in Output; a disconnected one reads not available and Run refuses.
- The coverage test fails when a new control of the tabs is not saved in Run presets.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "run-presets-every-runtime-setting",
  "sourcePr": 887,
  "archive": "openspec/changes/archive/2027-01-01-run-presets-every-runtime-setting/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-run-presets-every-runtime-setting/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "7ed55603a8fdc1facd08196301583f1e63b687be",
  "acceptanceScenarios": [
    "Switching Debug > Overlay or Close button on Desktop shows Custom in the Run presets menu.",
    "Save preset keeps Overlay and Close button, and choosing the preset brings them back for the next Run and Build.",
    "Reset to defaults returns Overlay and Close button to the app's own values.",
    "A preset saved before this change still applies and matches, with the app's own Overlay and Close button.",
    "Choosing a preset saved with another screen shows that screen in Output; a disconnected one reads not available and Run refuses.",
    "The coverage test fails when a new control of the tabs is not saved in Run presets."
  ],
  "archiveDigest": "d7d22d69cb421c869c1589ccf0f8f693e78ffa767c35ed2b0bf818232c588c0d",
  "specDigest": "46aaeccc2c8d8264075ec17b05c9d40198fd7f1bd8b93838c964876827a57942",
  "tasksDigest": "7ab21f0eb6e20c317525eb42ff0b483281c714cd9c32ed88fac027063ca49a62",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
