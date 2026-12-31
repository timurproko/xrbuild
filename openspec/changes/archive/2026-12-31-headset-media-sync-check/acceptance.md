# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A headset photo is finished as soon as it is saved and pulled, whatever the Quest's log says about media sync.
- Headset stereo photos logs what the headset said about media sync under each capture-service photo and never logs a raw line, account, file name or address.
- Recordings shows the headset-keeps-a-copy note once after a capture read as sync on, and not again after Got it on this PC.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-media-sync-check",
  "sourcePr": 769,
  "archive": "openspec/changes/archive/2026-12-31-headset-media-sync-check/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-headset-media-sync-check/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "a7c66f0a41932fe505c9863015364ca40f8e7a99",
  "acceptanceScenarios": [
    "A headset photo is finished as soon as it is saved and pulled, whatever the Quest's log says about media sync.",
    "Headset stereo photos logs what the headset said about media sync under each capture-service photo and never logs a raw line, account, file name or address.",
    "Recordings shows the headset-keeps-a-copy note once after a capture read as sync on, and not again after Got it on this PC."
  ],
  "archiveDigest": "37a3ab053ba040dadc6348f0f78854e96e4f80628a46711e474aaaf561010e4c",
  "specDigest": "c43c3d8b5bb5fbed5c8f6768f41fe55e287f5bcbd0feb27efd6d9d0a050e3dd5",
  "tasksDigest": "b952fd1319c8e85d802174f7cbdb0954683d2aab790c333b21a854d0b64a42e8",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
