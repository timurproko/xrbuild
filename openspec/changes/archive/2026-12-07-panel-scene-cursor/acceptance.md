# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Apps without a cursor option use auto: the scene arrow in 3D on a display reporting pointer_spans_panel, the system pointer elsewhere.
- Switching the view to 2D on such a display brings back the system pointer, and switching back to 3D brings back the arrow.
- Explicit system, ring and ring-dot choices behave as before on every display and view.
- With the capability, a real mouse at x across the window picks at x across the panel from the centre eye.
- Without the capability, stereo mouse picking keeps the eye-half mapping and its existing tests.
- A display plugin built before ABI 1.2 keeps working and reports no capability.
- Packaged builds and exports use auto with no launch parameter and ship no cursor image.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "panel-scene-cursor",
  "sourcePr": 147,
  "archive": "openspec/changes/archive/2026-12-07-panel-scene-cursor/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-07-panel-scene-cursor/acceptance.md",
  "finalizedDate": "2026-12-07",
  "specBaseSha": "7520f5186b1800094659a2990e0d52b7702592a3",
  "acceptanceScenarios": [
    "Apps without a cursor option use auto: the scene arrow in 3D on a display reporting pointer_spans_panel, the system pointer elsewhere.",
    "Switching the view to 2D on such a display brings back the system pointer, and switching back to 3D brings back the arrow.",
    "Explicit system, ring and ring-dot choices behave as before on every display and view.",
    "With the capability, a real mouse at x across the window picks at x across the panel from the centre eye.",
    "Without the capability, stereo mouse picking keeps the eye-half mapping and its existing tests.",
    "A display plugin built before ABI 1.2 keeps working and reports no capability.",
    "Packaged builds and exports use auto with no launch parameter and ship no cursor image."
  ],
  "archiveDigest": "ac1defaa56a2ce2d7eb38af7122a513a1458203a6495eb37f725bf179e484afd",
  "specDigest": "7cea57121a6aac2bfbf425233cfe4c635112d5f56490bdfacb6f19e6b9acc28a",
  "tasksDigest": "da7d1a076d3b7ee7df132f0d9de0d822b71a63251fbbbb8c742e3baca4b5274b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
