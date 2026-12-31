# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Debug Tests lists a step for each of the eight lanes and for the Native VR reference under Headset VR and MR.
- Cable, XR Build Dev, Dev server also runs once from saved MR (MR to VR to MR).
- Each lane switches both ways without a setting changed by hand and writes the Run settings back afterwards.
- A lane the setup cannot run is named with its reason in the log and is not recorded as complete.
- The manual Meta Browser lane shows the Enter press in the dialog before it waits.
- One log gives each lane's frame-time percentiles, missed frames, refresh rate and difference from native VR.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-lane-matrix",
  "sourcePr": 739,
  "archive": "openspec/changes/archive/2026-12-31-headset-lane-matrix/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-headset-lane-matrix/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "87acca819cad3d1ce817f1e9c7b034ce2aab7c14",
  "acceptanceScenarios": [
    "Debug Tests lists a step for each of the eight lanes and for the Native VR reference under Headset VR and MR.",
    "Cable, XR Build Dev, Dev server also runs once from saved MR (MR to VR to MR).",
    "Each lane switches both ways without a setting changed by hand and writes the Run settings back afterwards.",
    "A lane the setup cannot run is named with its reason in the log and is not recorded as complete.",
    "The manual Meta Browser lane shows the Enter press in the dialog before it waits.",
    "One log gives each lane's frame-time percentiles, missed frames, refresh rate and difference from native VR."
  ],
  "archiveDigest": "60be9d545f9ec42d7a726314bdfe396378b7c4431451ad9fe2b2e9287ced40f8",
  "specDigest": "65afba35eaf1312fc174f6270c274f09d3b230eac445f37978f0951787e580e5",
  "tasksDigest": "7133b09ee63a602a87a687c1fb6a275476c2c3ffca40e5882a2d3739d5197952",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
