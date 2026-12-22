# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- At tracking 28 fps, a recorded wrist moving faster than 0.3 m/s is drawn in steps that change by under 5.5 mm from draw to draw.
- A hand that stops overshoots by under 1 cm at tracking 30 and 60 fps.
- At tracking 60 fps the drawn hand stays within 1 mm of the previous behavior.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "glide-between-hand-poses",
  "sourcePr": 404,
  "archive": "openspec/changes/archive/2026-12-22-glide-between-hand-poses/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-glide-between-hand-poses/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "98ab6e1cb56bf72ca048cda6aee65b16516b94ff",
  "acceptanceScenarios": [
    "At tracking 28 fps, a recorded wrist moving faster than 0.3 m/s is drawn in steps that change by under 5.5 mm from draw to draw.",
    "A hand that stops overshoots by under 1 cm at tracking 30 and 60 fps.",
    "At tracking 60 fps the drawn hand stays within 1 mm of the previous behavior."
  ],
  "archiveDigest": "c47997c075200b1d93a265aad1227c7fda79fc60463a85db1df87272545eed24",
  "specDigest": "18cad3b2e12f6760b83c86b47f8ea74de6b640d6952ea3fa9f324cb1aff90083",
  "tasksDigest": "009604ad3872716a8c914f7003399dd0cbbe619a7bee07edd42e08a418fbe892",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
