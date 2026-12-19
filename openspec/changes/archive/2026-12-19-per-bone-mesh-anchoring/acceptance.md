# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Between fits, a bent finger's mesh vertices follow the current finger bones instead of keeping the fitted bend.
- While the palm anchor is held, the fit is drawn rigidly with the palm as before.
- Vertex weights come only from the mesh and the final skeleton, with no plugin data and no tie to a hands layer.
- The residual gate, retention lifetime and palm placement are unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "per-bone-mesh-anchoring",
  "sourcePr": 266,
  "archive": "openspec/changes/archive/2026-12-19-per-bone-mesh-anchoring/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-per-bone-mesh-anchoring/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "bbd778d2f89080fa86caa47b3b0e8b3f379f3f18",
  "acceptanceScenarios": [
    "Between fits, a bent finger's mesh vertices follow the current finger bones instead of keeping the fitted bend.",
    "While the palm anchor is held, the fit is drawn rigidly with the palm as before.",
    "Vertex weights come only from the mesh and the final skeleton, with no plugin data and no tie to a hands layer.",
    "The residual gate, retention lifetime and palm placement are unchanged."
  ],
  "archiveDigest": "b00bcb329c7a2e6882c260725780f3ef4a4f527d85c0b67eb5b5eeaa7a319928",
  "specDigest": "692aef6cece744d340dd4b5b00528b850f7e8ede9353c668715f9b73918b3a00",
  "tasksDigest": "6715e41aac2b0e43e9c4d22634ea950b324ff004e09e225e421a2a01cf457a4f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
