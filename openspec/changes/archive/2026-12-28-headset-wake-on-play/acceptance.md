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
  "specBaseSha": "4bd630bd09e6cb476c682aae9d62f4f7bf10dac3",
  "acceptanceScenarios": [
    "A cable Play on a sleeping Quest stays in its starting state, then opens the app exactly once after the headset reads awake.",
    "Stop while waiting opens nothing and hands the sensor back."
  ],
  "archiveDigest": "095a08ee360e370041031eff6bc113ad0367a7a6f0545a19a5c2636f21bd77b6",
  "specDigest": "b5d349071de4bbfb89c7ee8cf8e8abf191a504e341aa0b29e18174a7a13e8657",
  "tasksDigest": "3ddd5c3c2382561dad048f921399dff3a23f16a891acbde82e91947e53a13bab",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
