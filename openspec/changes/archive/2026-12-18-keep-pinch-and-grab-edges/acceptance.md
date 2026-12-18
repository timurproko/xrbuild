# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A pinch that starts and ends in 33 ms between two render frames 66 ms apart gives the Interactor exactly one start and one end, and the pointer one pointerdown and one pointerup.
- A pinch held across 60 fps frames behaves as before: one start, one end.
- A reused hand id keeps counting, and each reader sees only the edges since its own previous frame.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-pinch-and-grab-edges",
  "sourcePr": 248,
  "archive": "openspec/changes/archive/2026-12-18-keep-pinch-and-grab-edges/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-18-keep-pinch-and-grab-edges/acceptance.md",
  "finalizedDate": "2026-12-18",
  "specBaseSha": "a1b742dbec775986cc6d20d0fddaa63dd2355e83",
  "acceptanceScenarios": [
    "A pinch that starts and ends in 33 ms between two render frames 66 ms apart gives the Interactor exactly one start and one end, and the pointer one pointerdown and one pointerup.",
    "A pinch held across 60 fps frames behaves as before: one start, one end.",
    "A reused hand id keeps counting, and each reader sees only the edges since its own previous frame."
  ],
  "archiveDigest": "a239dc978acb410382a6df67091ca7c75e134178b88c50b2e61b876f5548affb",
  "specDigest": "56a1d72b12cd6bdb0cc0d1dd3d9b970ea748aa8e4fdbf6e3516bc0243b277dd4",
  "tasksDigest": "5a220dbfe23595f4db05d5642b0660e62b970b43b2e84e65180f219f0a7461bc",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
