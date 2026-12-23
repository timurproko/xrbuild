# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A boolean plugin setting shows its label, an On/Off switch matching its saved value and its hint, in one column of its card.
- Turning the switch saves the same true or false value the checkbox did, and a disabled plugin's switch is disabled.
- Render's section with Sync render with tracking and its three steppers is headed FPS, and its saved settings keep their names.
- A running source export's dialog is titled Exporting, and closing it leaves Exporting... with a spinner in the status bar until the export ends.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fps-heading-and-export-status",
  "sourcePr": 432,
  "archive": "openspec/changes/archive/2026-12-23-fps-heading-and-export-status/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-fps-heading-and-export-status/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "989aee010ae86c8f8dcb02494bf5e250230d8630",
  "acceptanceScenarios": [
    "A boolean plugin setting shows its label, an On/Off switch matching its saved value and its hint, in one column of its card.",
    "Turning the switch saves the same true or false value the checkbox did, and a disabled plugin's switch is disabled.",
    "Render's section with Sync render with tracking and its three steppers is headed FPS, and its saved settings keep their names.",
    "A running source export's dialog is titled Exporting, and closing it leaves Exporting... with a spinner in the status bar until the export ends."
  ],
  "archiveDigest": "625a9fb610d9ded9d6d9854a6d4017b3fddcf7da0ce7d55aeeed9fbd46686727",
  "specDigest": "cb0eaa4d56dbdf913ac63674c517880729a9933ebb2ef02599b0a015153d11e4",
  "tasksDigest": "9a42487e4d565a09e71cb04e5e6680f1b6e104fa70626f62973d5100e2d9877d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
