# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Swatches, OptionTiles, StepBar and Stepper draw in the Default, Accent, Glass and Hardware themes and sit in the UI Kit showcase.
- A step not yet reached stays disabled and a stepper stops at its range.
- A control set by voice shows a ring for 1.5 seconds with Action feedback on, and none with it off.
- Voice Assistant commands for swatches, tiles, stepper and step bar work in English, Russian, Ukrainian, Polish and German.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-new-controls",
  "sourcePr": 941,
  "archive": "openspec/changes/archive/2027-01-02-add-new-controls/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-add-new-controls/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "35bb7316b7c1f048ca41fd3b03f00336ced4a634",
  "acceptanceScenarios": [
    "Swatches, OptionTiles, StepBar and Stepper draw in the Default, Accent, Glass and Hardware themes and sit in the UI Kit showcase.",
    "A step not yet reached stays disabled and a stepper stops at its range.",
    "A control set by voice shows a ring for 1.5 seconds with Action feedback on, and none with it off.",
    "Voice Assistant commands for swatches, tiles, stepper and step bar work in English, Russian, Ukrainian, Polish and German."
  ],
  "archiveDigest": "829157d9b6bf4a9cb3109be0936f72daa17132c622983bf738c621bd1b567f53",
  "specDigest": "a97316377e07567f16db0e5dd4fc713bf01ff1e7107401cf80e6d2366b5f65ca",
  "tasksDigest": "60dcc915453fbf8275e4c69b1e021070691eb7f356ca5417b155fa3fbcfcfcf4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
