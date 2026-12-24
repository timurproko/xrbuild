# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Typing 9 runs the app with the camera view off, then on, for 60 s each with nothing switched by hand and no saved setting changed.
- The log gives page fps, hand fps and each camera's frames a second per run, and a verdict on tracking fps within 5% and about 60 camera frames a second.
- The log says when the host streamed the camera images, and a view off run with images streamed is named as not a reading with the view off.
- A stale hand tracker build stops the check before any app starts, and an app with no camera input ends it with a message saying so.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-camera-view-pc-check",
  "sourcePr": 471,
  "archive": "openspec/changes/archive/2026-12-24-add-camera-view-pc-check/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-add-camera-view-pc-check/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "daf275aeed2f107bf22b5e014d665f2f87e06846",
  "acceptanceScenarios": [
    "Typing 9 runs the app with the camera view off, then on, for 60 s each with nothing switched by hand and no saved setting changed.",
    "The log gives page fps, hand fps and each camera's frames a second per run, and a verdict on tracking fps within 5% and about 60 camera frames a second.",
    "The log says when the host streamed the camera images, and a view off run with images streamed is named as not a reading with the view off.",
    "A stale hand tracker build stops the check before any app starts, and an app with no camera input ends it with a message saying so."
  ],
  "archiveDigest": "e6ee230267e224d33c5a632154f89afe0378b161d0ce907e7f429bc6819a28a4",
  "specDigest": "ec9181f1fa0ced13bf447724d6812e2c6b97bdf5cf71405cc40f29c27801530f",
  "tasksDigest": "673bfc094e1e4c68b649c6f8c4c3f807e44c80517af80ca010f20d98d76b8545",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
