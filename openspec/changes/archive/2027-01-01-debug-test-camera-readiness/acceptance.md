# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The camera is enabled at the Hands only and first Hand appearance questions while both recordings reads are pending.
- A new headset photo can be opened and copied without answering the question or reloading the panel.
- The specification keeps the camera disabled while the test prepares its app and no app is running yet.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-test-camera-readiness",
  "sourcePr": 812,
  "archive": "openspec/changes/archive/2027-01-01-debug-test-camera-readiness/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-debug-test-camera-readiness/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "79890551947859ee6c12e03ed0fda9e06e53060b",
  "acceptanceScenarios": [
    "The camera is enabled at the Hands only and first Hand appearance questions while both recordings reads are pending.",
    "A new headset photo can be opened and copied without answering the question or reloading the panel.",
    "The specification keeps the camera disabled while the test prepares its app and no app is running yet."
  ],
  "archiveDigest": "641b175b71117c39c4126603626b671bf4b793e248ef70246d9a9fdf6be7fcc0",
  "specDigest": "73dd829706cd2b4feae5e9868ae4f2e7b97eb6c78880d15a3d73e7e319da5f27",
  "tasksDigest": "9700ca9b64a76514158203169f570e7ce4598f0980689379e08f92c71923b76e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
