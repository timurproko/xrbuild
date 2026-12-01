# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Hover outlines, disabled fields and dropdown selection look and respond the same across the panel.
- Every job dialog closes through a corner X that leaves its job running, and shows Cancel from the first frame.
- Headset Setup lists four prerequisites, installs each after its license is accepted, and then shows Build.
- A pending component rebuild shows Locked until rebuild on Publish and Build instead of an error.
- Headset packages and source exports no longer fail on test files or bundled dependency READMEs.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "polish-panel-and-headset-setup",
  "sourcePr": 104,
  "archive": "openspec/changes/archive/2026-12-01-polish-panel-and-headset-setup/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-01-polish-panel-and-headset-setup/acceptance.md",
  "finalizedDate": "2026-12-01",
  "specBaseSha": "8b7a8db19e73b732df49747f2dd5c7bb9bd23f84",
  "acceptanceScenarios": [
    "Hover outlines, disabled fields and dropdown selection look and respond the same across the panel.",
    "Every job dialog closes through a corner X that leaves its job running, and shows Cancel from the first frame.",
    "Headset Setup lists four prerequisites, installs each after its license is accepted, and then shows Build.",
    "A pending component rebuild shows Locked until rebuild on Publish and Build instead of an error.",
    "Headset packages and source exports no longer fail on test files or bundled dependency READMEs."
  ],
  "archiveDigest": "7cad439be86672c363ff59227f758a796f2831a8acc403dd83f06b6dbf6328b0",
  "specDigest": "72c3adae906a6b25a2d378fe8de94e80bd26c609bbedfe26ae43ced9359d7518",
  "tasksDigest": "9c05b4d05fd265040bd7b96bd50e77581cc375c62f405a6436f7964ba98be7ff",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
