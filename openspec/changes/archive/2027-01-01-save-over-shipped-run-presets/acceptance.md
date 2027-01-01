# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Save to lists every named Run preset in menu order, including shipped Headset presets.
- Saving over Default stores the current values in the workspace at the same name and position; applying it copies those values to the app.
- Restore shipped preset removes only the workspace override from the same row, without writing the app's working values.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "save-over-shipped-run-presets",
  "sourcePr": 856,
  "archive": "openspec/changes/archive/2027-01-01-save-over-shipped-run-presets/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-save-over-shipped-run-presets/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "6aacee879e21388587eecabf81b06dd26f270981",
  "acceptanceScenarios": [
    "Save to lists every named Run preset in menu order, including shipped Headset presets.",
    "Saving over Default stores the current values in the workspace at the same name and position; applying it copies those values to the app.",
    "Restore shipped preset removes only the workspace override from the same row, without writing the app's working values."
  ],
  "archiveDigest": "df75bf36e4d1c99131fdd9506ae7e439f719ff902d986adbc0d549f8c138f816",
  "specDigest": "fc9a3569cb17660c7e352867de6f37071b6eb817c144e98b297f303b619a82ed",
  "tasksDigest": "02aa6ab95084c76d73852daaec26ede9c47c76d1451e0a6e5f57fabcdd3c1456",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
