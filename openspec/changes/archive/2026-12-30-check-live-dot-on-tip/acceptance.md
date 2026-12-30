# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Live Pointer asks whether the dot is on the tip once for a hand ray and once for a controller ray.
- Each Live Pointer and Input log line gives the dot's drawn distance from its ray's tip beside its distance from the aim.
- A dot drawn more than 5 mm from its ray's tip is marked wrong in the log even when its distance from the aim is 0 mm.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "check-live-dot-on-tip",
  "sourcePr": 698,
  "archive": "openspec/changes/archive/2026-12-30-check-live-dot-on-tip/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-check-live-dot-on-tip/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "e5217aedf34b54501a038adcd467bb2819476251",
  "acceptanceScenarios": [
    "Live Pointer asks whether the dot is on the tip once for a hand ray and once for a controller ray.",
    "Each Live Pointer and Input log line gives the dot's drawn distance from its ray's tip beside its distance from the aim.",
    "A dot drawn more than 5 mm from its ray's tip is marked wrong in the log even when its distance from the aim is 0 mm."
  ],
  "archiveDigest": "6c7f1d6a8383d1afeb870c91d2937c1b17afacacc58771a81d0559aaee3aae56",
  "specDigest": "3eb4610174d872205273b68b883ac06f3a398232f2465f1227f5e81d26813f53",
  "tasksDigest": "d2c41dcbb9e1db6207975eb9091d91c072760d4cf60c9cff4378d5917a98b2d0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
