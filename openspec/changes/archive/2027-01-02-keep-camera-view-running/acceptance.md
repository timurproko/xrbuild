# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Camera view logs why host preflight failed and runs both views without requesting a rebuild.
- A reported outdated hand tracker still stops Camera view before the app starts.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-camera-view-running",
  "sourcePr": 956,
  "archive": "openspec/changes/archive/2027-01-02-keep-camera-view-running/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-keep-camera-view-running/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "14d1ee09849e91c92314b5c38c0c37935fde1892",
  "acceptanceScenarios": [
    "Camera view logs why host preflight failed and runs both views without requesting a rebuild.",
    "A reported outdated hand tracker still stops Camera view before the app starts."
  ],
  "archiveDigest": "d1cefea7fbd67366d0603be6ad4eccf0fab7d43c6a503ab642861ed2f397e51e",
  "specDigest": "1927b8e68d84363dcc7ef3fee57045ce203ea59664a343a18fb3445eebfdaed3",
  "tasksDigest": "37834be10b483aedf1d6749f8b7697510a674cca512170d56f45548de148e53b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
