# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Embedded Headset builds include the app and do not require publishing.
- Published Headset builds continue to open the published app when Embedded is off.
- Unpublished apps show publication guidance only when Embedded is off.
- Build does not display settings re-publishing hints.
- The device check covers launch, continued access and offline reopening on a headset.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-embedded-package",
  "sourcePr": 613,
  "archive": "openspec/changes/archive/2026-12-29-headset-embedded-package/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-headset-embedded-package/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "b634633690564e76565fc996844016761a8efd73",
  "acceptanceScenarios": [
    "Embedded Headset builds include the app and do not require publishing.",
    "Published Headset builds continue to open the published app when Embedded is off.",
    "Unpublished apps show publication guidance only when Embedded is off.",
    "Build does not display settings re-publishing hints.",
    "The device check covers launch, continued access and offline reopening on a headset."
  ],
  "archiveDigest": "2de7086d55c9e091158721a673fff8e84b26bc39fcb77dec3ff2c351b527ff5d",
  "specDigest": "a1a2f407e83f072f632041783dc610471f8bd9a413610c57df5fa0998e15d9d8",
  "tasksDigest": "6eb3556587f992e75accf36e2f50a2ef5e4a7b658001d9043aebf1b8202b65db",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
