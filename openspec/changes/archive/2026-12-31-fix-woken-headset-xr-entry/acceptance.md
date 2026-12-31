# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- XR Build Dev on a woken Quest keeps the simulated put-on through its request for XR and its session, and hands it back at its first immersive frame
- XR Build Dev that stops after asking for XR on a woken Quest hands the sensor back and still falls back to Meta Browser in the same run
- Meta Browser's page still hands the sensor back as soon as it loads, and Stop, a failed start and the no-page deadline still hand it back

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fix-woken-headset-xr-entry",
  "sourcePr": 782,
  "archive": "openspec/changes/archive/2026-12-31-fix-woken-headset-xr-entry/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-fix-woken-headset-xr-entry/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "c7fb787415a204f4c353fa3966317559f1decd05",
  "acceptanceScenarios": [
    "XR Build Dev on a woken Quest keeps the simulated put-on through its request for XR and its session, and hands it back at its first immersive frame",
    "XR Build Dev that stops after asking for XR on a woken Quest hands the sensor back and still falls back to Meta Browser in the same run",
    "Meta Browser's page still hands the sensor back as soon as it loads, and Stop, a failed start and the no-page deadline still hand it back"
  ],
  "archiveDigest": "7eead31225caae2829667e5eef6694680c4e2053b01dfd82285a4ceecc897d04",
  "specDigest": "6b7eb9a00c5615e7e5fb325daea711e0970d555146d7a02b72c6a2384cf66b46",
  "tasksDigest": "1f57083062bb8d2adda939bff4de95983f48e4b542e14f0a75994722abf545e4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
