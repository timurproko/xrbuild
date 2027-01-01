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
  "specBaseSha": "dd0ea9081fa6e854e96a6132892335b208e527ee",
  "acceptanceScenarios": [
    "The camera is enabled at the Hands only and first Hand appearance questions while both recordings reads are pending.",
    "A new headset photo can be opened and copied without answering the question or reloading the panel.",
    "The specification keeps the camera disabled while the test prepares its app and no app is running yet."
  ],
  "archiveDigest": "c3b559b90fb86fbfdbb76303e8e87f70e30cc7fae24aa6c22894b23587d6b7d5",
  "specDigest": "f35f2f76c19ea2f3fdef50fa3169dd927329953cab3bd5e9b5903edbc2bc747f",
  "tasksDigest": "9700ca9b64a76514158203169f570e7ce4598f0980689379e08f92c71923b76e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
