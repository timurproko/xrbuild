# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Headset apps leave the Hand ray off unless app.json stores `headset.handRay: true`; Hands off also turns it off.
- With the Hand ray on, a far Button clicks and a far Slider drags from a tracked hand's pinch, with source `hand-ray`.
- The hand's ray switches off within 0.10 m of an enabled control or on any touch hover or hold, and returns only beyond 0.13 m after 0.15 s.
- A pinch begun near a control never presses through the ray, and a ray drag keeps its target until the pinch opens.
- A lost hand ends its ray hold as `lost`, and a hand ray and a controller can hold different controls at once.
- Each pointing hand draws the controller's ray and hit cursor, hidden while its ray is off.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hand-ray",
  "sourcePr": 168,
  "archive": "openspec/changes/archive/2026-12-09-hand-ray/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-hand-ray/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "afb1fb173e99dcb88cf236c7eb045f3b5ce847f3",
  "acceptanceScenarios": [
    "Headset apps leave the Hand ray off unless app.json stores `headset.handRay: true`; Hands off also turns it off.",
    "With the Hand ray on, a far Button clicks and a far Slider drags from a tracked hand's pinch, with source `hand-ray`.",
    "The hand's ray switches off within 0.10 m of an enabled control or on any touch hover or hold, and returns only beyond 0.13 m after 0.15 s.",
    "A pinch begun near a control never presses through the ray, and a ray drag keeps its target until the pinch opens.",
    "A lost hand ends its ray hold as `lost`, and a hand ray and a controller can hold different controls at once.",
    "Each pointing hand draws the controller's ray and hit cursor, hidden while its ray is off."
  ],
  "archiveDigest": "4202b940c1c4c7202525f9b51b3963680dcd960ee526a4b77f766b96e6baedcb",
  "specDigest": "fae991c832b8c8e9dbdc71b9d0de205cc1d37a1aa376c74c10187009f8122abc",
  "tasksDigest": "7129d985603a56af8874997b9809a51daef4ea5dea227444755cb0eebdf350f4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
