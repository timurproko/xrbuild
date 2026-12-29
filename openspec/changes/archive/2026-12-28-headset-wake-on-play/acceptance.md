# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A cable Play on a sleeping Quest stays in its starting state, then opens the app exactly once after the headset reads awake.
- Stop while waiting opens nothing and hands the sensor back.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-wake-on-play",
  "sourcePr": 610,
  "archive": "openspec/changes/archive/2026-12-28-headset-wake-on-play/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-28-headset-wake-on-play/acceptance.md",
  "finalizedDate": "2026-12-28",
  "specBaseSha": "59ee0ba89aca8b519505b2efe1888ad51cdea9fd",
  "acceptanceScenarios": [
    "A cable Play on a sleeping Quest stays in its starting state, then opens the app exactly once after the headset reads awake.",
    "Stop while waiting opens nothing and hands the sensor back."
  ],
  "archiveDigest": "c7797feb703e8f2843b8fc90875dcf6d4c9f121d82eee283faeb1dad137c32fa",
  "specDigest": "18080c1bf1674047c16b70f73e2bb00561b45784fb974729e7807a8c498146cf",
  "tasksDigest": "3ddd5c3c2382561dad048f921399dff3a23f16a891acbde82e91947e53a13bab",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
