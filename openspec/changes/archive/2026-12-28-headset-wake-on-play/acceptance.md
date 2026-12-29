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
  "specBaseSha": "27bb610eec37c811ca45c2d38aaeef2177684536",
  "acceptanceScenarios": [
    "A cable Play on a sleeping Quest stays in its starting state, then opens the app exactly once after the headset reads awake.",
    "Stop while waiting opens nothing and hands the sensor back."
  ],
  "archiveDigest": "cfefe4cc976b60ad7ad2c5c99231f703699518013381583c215c9a672ec24ba0",
  "specDigest": "d74f0a04df09e9eec2723cfa6477511d994c6bd4786e01f515d06362c69c4d0c",
  "tasksDigest": "3ddd5c3c2382561dad048f921399dff3a23f16a891acbde82e91947e53a13bab",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
