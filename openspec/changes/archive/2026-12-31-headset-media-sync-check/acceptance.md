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
  "specBaseSha": "4ed64a5a00084c9b630f6d30c9f54781ad082299",
  "acceptanceScenarios": [
    "A headset photo is finished as soon as it is saved and pulled, whatever the Quest's log says about media sync.",
    "Headset stereo photos logs what the headset said about media sync under each capture-service photo and never logs a raw line, account, file name or address.",
    "Recordings shows the headset-keeps-a-copy note once after a capture read as sync on, and not again after Got it on this PC."
  ],
  "archiveDigest": "37a3ab053ba040dadc6348f0f78854e96e4f80628a46711e474aaaf561010e4c",
  "specDigest": "5557950977c3aa1efe16517ff743fcaca59686675673dc6c7b6674673c282f38",
  "tasksDigest": "b952fd1319c8e85d802174f7cbdb0954683d2aab790c333b21a854d0b64a42e8",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
