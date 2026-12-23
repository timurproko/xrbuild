# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With Smoothing on at a 69 ms display lead, a hand moving at 1 m/s tracked at 60 fps is drawn within 3 mm of where it is when the frame lights the panel.
- With Smoothing on, a pose too old to predict is carried at most Prediction plus the display lead beyond 8 ms.
- At an 8 ms display lead, a shorter one or none, Smoothing draws the same joints as before.
- Smoothing off, a browser, a WebXR session and an older runtime that sends no display lead behave as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "smoothing-display-lead",
  "sourcePr": 451,
  "archive": "openspec/changes/archive/2026-12-23-smoothing-display-lead/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-smoothing-display-lead/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "7c36a9843e0e41044404e725023e932eb68f6ca0",
  "acceptanceScenarios": [
    "With Smoothing on at a 69 ms display lead, a hand moving at 1 m/s tracked at 60 fps is drawn within 3 mm of where it is when the frame lights the panel.",
    "With Smoothing on, a pose too old to predict is carried at most Prediction plus the display lead beyond 8 ms.",
    "At an 8 ms display lead, a shorter one or none, Smoothing draws the same joints as before.",
    "Smoothing off, a browser, a WebXR session and an older runtime that sends no display lead behave as before."
  ],
  "archiveDigest": "59629762fd76a8a747efb44ae11b8e0ebca66504d4b8502666fd437235349689",
  "specDigest": "f953292880df20bb58b120da03024f1d38f2d0afe5b64907e4934b237338885a",
  "tasksDigest": "4643cf159a9ad9347b4e50e77e2943eee0c5ef993c1caf53b916979e6eaa1e84",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
