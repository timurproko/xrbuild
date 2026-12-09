# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A Mouse-only app built or published for a headset platform resolves Hand to core WebXR hands with no skipped-Hand notice.
- A headset build never writes or pins the workspace Hands choice; a preset naming a desktop tracker stays as it was.
- Setting headset hands to false gives the headset page hand policy off, and its session requests no hand-tracking feature.
- Headset pages declare their hands and controllers inputs before the app module runs; host and Browser pages carry none.
- The runtime exposes the declared inputs as runtime.xrInputs and requests hand-tracking only when hands are on.
- The headset Build tab shows Hands and Controllers checked by default, stores only false, and removes the setting when both are on.
- Host targets and the Browser target (webxr without a platform) resolve Hand exactly as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-input-default",
  "sourcePr": 162,
  "archive": "openspec/changes/archive/2026-12-09-headset-input-default/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-headset-input-default/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "225b8c14dfcf3a7f4c2ccce7893aede97a602ad3",
  "acceptanceScenarios": [
    "A Mouse-only app built or published for a headset platform resolves Hand to core WebXR hands with no skipped-Hand notice.",
    "A headset build never writes or pins the workspace Hands choice; a preset naming a desktop tracker stays as it was.",
    "Setting headset hands to false gives the headset page hand policy off, and its session requests no hand-tracking feature.",
    "Headset pages declare their hands and controllers inputs before the app module runs; host and Browser pages carry none.",
    "The runtime exposes the declared inputs as runtime.xrInputs and requests hand-tracking only when hands are on.",
    "The headset Build tab shows Hands and Controllers checked by default, stores only false, and removes the setting when both are on.",
    "Host targets and the Browser target (webxr without a platform) resolve Hand exactly as before."
  ],
  "archiveDigest": "7130a25d23509d3a90000d81e631c4bbc5e6e64aab6e12ee1b37597e14e92295",
  "specDigest": "7ec7c84d46574821d593e4ed53e315ef9555488c747503c898ce3e6d1f030d71",
  "tasksDigest": "69303c4797b0e49c77dd7688d08247b8962ccdbf7528e78f05a179ce52b37ec9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
