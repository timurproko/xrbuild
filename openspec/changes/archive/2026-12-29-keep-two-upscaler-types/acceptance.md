# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Switching only Type at Upscale 50% updates rendered pixels in either direction without changing scene size.
- Both selections show the same two choices, Linear and FSR1, while Resolution can still show Default.
- The default is FSR1, including for old saved Default values, while explicitly saved Linear stays Linear.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-two-upscaler-types",
  "sourcePr": 622,
  "archive": "openspec/changes/archive/2026-12-29-keep-two-upscaler-types/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-keep-two-upscaler-types/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "b338eb1146f57f1a1257be2ed12e25a4489c5c46",
  "acceptanceScenarios": [
    "Switching only Type at Upscale 50% updates rendered pixels in either direction without changing scene size.",
    "Both selections show the same two choices, Linear and FSR1, while Resolution can still show Default.",
    "The default is FSR1, including for old saved Default values, while explicitly saved Linear stays Linear."
  ],
  "archiveDigest": "b954bc688de3a41d1ca121a5e023732dce50b0bd669aa272b2aba93b9a4d2018",
  "specDigest": "6083a209840a5fd00c856e86afbd30a385e42bbbc3b81c6c9e201d755d8e8530",
  "tasksDigest": "070aa400c7fa330dd8463cc6b693620323808c4cc3008d5a093979a8c2ab1e20",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
