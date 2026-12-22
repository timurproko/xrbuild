# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- At tracking 30 fps, a recorded fast hand draws no repeated position while the wrist moves faster than 0.4 m/s.
- A hand that stops overshoots by under 1 cm at tracking 30 and 60 fps.
- At tracking 60 fps the drawn hand stays within 1 mm of the previous behavior.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hand-gap-prediction",
  "sourcePr": 397,
  "archive": "openspec/changes/archive/2026-12-22-hand-gap-prediction/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-hand-gap-prediction/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "d502d7a4900feb9502d2239da30fca13068fded1",
  "acceptanceScenarios": [
    "At tracking 30 fps, a recorded fast hand draws no repeated position while the wrist moves faster than 0.4 m/s.",
    "A hand that stops overshoots by under 1 cm at tracking 30 and 60 fps.",
    "At tracking 60 fps the drawn hand stays within 1 mm of the previous behavior."
  ],
  "archiveDigest": "191ec4fd6b0e57b1aaf0b3fa286905fd1105fb830d2b6afbd6209e81a48edd9f",
  "specDigest": "11d9e176e8292855ec661c93f791dbcf4a0b4d0dadc5744d344ec73f794e6414",
  "tasksDigest": "ea724e39634c271434ee031102a84f8a8beb4a6686a27650f672c3404e020365",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
