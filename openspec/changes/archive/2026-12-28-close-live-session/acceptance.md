# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The original live commits are present unchanged; the isolated remote-base and final-branch type checks pass using separate dependency installs.
- The headset PC check requires a fresh admitted immersive draw after reload and prompts for Enter only on the manual path; it does not treat the panel's Running label as a draw.
- First Play with XR Build Dev can still fail while the headset is asleep because Meta Browser can crash. That remains separate work; retry and fallback do not dismiss the system dialog.
- This delivery does not establish simultaneous hand and controller input or packaged immersive launch. The optional local development launcher does not change packaged launch behavior.
- Focused checks passed for packaging, publication shutdown, audited prerequisite resources, Headset Run, WebXR, Agents, panel UI, Debug, UI Kit and PC checks, using Chrome or stand-ins where applicable.
- Hardware, provisioned Android tools and private-app fixture probes are not part of local verification. The existing live panels and private workspace were left untouched.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "close-live-session",
  "sourcePr": 584,
  "archive": "openspec/changes/archive/2026-12-28-close-live-session/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-28-close-live-session/acceptance.md",
  "finalizedDate": "2026-12-28",
  "specBaseSha": "822d7796ce2005274abdb1cf1122febae1d0322f",
  "acceptanceScenarios": [
    "The original live commits are present unchanged; the isolated remote-base and final-branch type checks pass using separate dependency installs.",
    "The headset PC check requires a fresh admitted immersive draw after reload and prompts for Enter only on the manual path; it does not treat the panel's Running label as a draw.",
    "First Play with XR Build Dev can still fail while the headset is asleep because Meta Browser can crash. That remains separate work; retry and fallback do not dismiss the system dialog.",
    "This delivery does not establish simultaneous hand and controller input or packaged immersive launch. The optional local development launcher does not change packaged launch behavior.",
    "Focused checks passed for packaging, publication shutdown, audited prerequisite resources, Headset Run, WebXR, Agents, panel UI, Debug, UI Kit and PC checks, using Chrome or stand-ins where applicable.",
    "Hardware, provisioned Android tools and private-app fixture probes are not part of local verification. The existing live panels and private workspace were left untouched."
  ],
  "archiveDigest": "51cb8665eb4de1a7245cfe0a63c377cb34505cd78ee790c7b541c8c5a7ea014c",
  "specDigest": "e62d04ca1200a4aec184c43494058eb09f6590f27fffa3d632aec1fc19c79018",
  "tasksDigest": "98d6ed79176808fae5f4e9e3ba587f7eb169002610ea5ee6d063c36bb0a4d89f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
