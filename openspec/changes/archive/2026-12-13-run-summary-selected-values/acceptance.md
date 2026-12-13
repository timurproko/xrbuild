# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- An app with Input set to None shows no input chip, while the Input selector still reads None.
- Selected inputs keep one chip, such as Mouse, Keyboard, in declaration order.
- The Desktop and Browser 2D switch shows a 2D chip when on and a 3D chip when off.
- A 3D display provider's chip names its screen without its default mode, so the summary never reads 3D and 2D together.
- Run declarations may declare a switch offLabel; an emptyLabel is still accepted and never shown.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "run-summary-selected-values",
  "sourcePr": 214,
  "archive": "openspec/changes/archive/2026-12-13-run-summary-selected-values/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-13-run-summary-selected-values/acceptance.md",
  "finalizedDate": "2026-12-13",
  "specBaseSha": "5dc73515e229e0d9e56d088a5bba7f9b1dd8e232",
  "acceptanceScenarios": [
    "An app with Input set to None shows no input chip, while the Input selector still reads None.",
    "Selected inputs keep one chip, such as Mouse, Keyboard, in declaration order.",
    "The Desktop and Browser 2D switch shows a 2D chip when on and a 3D chip when off.",
    "A 3D display provider's chip names its screen without its default mode, so the summary never reads 3D and 2D together.",
    "Run declarations may declare a switch offLabel; an emptyLabel is still accepted and never shown."
  ],
  "archiveDigest": "4d74d1b3f40b499b2230527da12bcabdad1d97024426236c7861a8d5d565e01c",
  "specDigest": "32dff6d8bd46b72ffcfe13d2b028c52d70ffe0e6c7fcebf416abd68dccc267c5",
  "tasksDigest": "1b9ecd3fa5f4715dfe3b57dfcc706a35561c9250507be94651f45fe58b6d85f6",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
