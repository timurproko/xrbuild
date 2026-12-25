# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Launcher and UI Kit take the identity their site already serves them under, and an ID minted earlier by the Publish tab is replaced.
- A publisher chosen during an app's first publication save is written with that app's ID instead of being refused.
- A published app that is not live because of package associations says so instead of reporting a version difference.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "core-apps-published-state",
  "sourcePr": 539,
  "archive": "openspec/changes/archive/2026-12-25-core-apps-published-state/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-core-apps-published-state/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "d5d13937944ba54eb1cec1e5a3b4ed7b1582ab07",
  "acceptanceScenarios": [
    "Launcher and UI Kit take the identity their site already serves them under, and an ID minted earlier by the Publish tab is replaced.",
    "A publisher chosen during an app's first publication save is written with that app's ID instead of being refused.",
    "A published app that is not live because of package associations says so instead of reporting a version difference."
  ],
  "archiveDigest": "98ff0bde69139dad2f4efe3241fbd715a3f601c825a03263e088042ecf91adc6",
  "specDigest": "24e3b217c1ca9a62de550dca06ec8c3e6cd48caa7bf730461c8b2c6be108df38",
  "tasksDigest": "9e7167fc5a28504aa947a2395ac2a02d3b116995bd746cd5de18f26ac918490f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
