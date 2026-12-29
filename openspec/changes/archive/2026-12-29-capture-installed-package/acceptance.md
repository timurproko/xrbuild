# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The installed-package check starts the selected Windows executable with its frozen configuration and existing cache.
- The report identifies the executable and includes its fresh host log, or explains why a log cannot be attributed to the launch.
- The check reports hand frames or the startup failure without falling back to the control panel.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "capture-installed-package",
  "sourcePr": 645,
  "archive": "openspec/changes/archive/2026-12-29-capture-installed-package/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-capture-installed-package/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "6a79381a423c01db98e25ad069d998c33640070b",
  "acceptanceScenarios": [
    "The installed-package check starts the selected Windows executable with its frozen configuration and existing cache.",
    "The report identifies the executable and includes its fresh host log, or explains why a log cannot be attributed to the launch.",
    "The check reports hand frames or the startup failure without falling back to the control panel."
  ],
  "archiveDigest": "f7c5bf83d772f0c96eeae9e2e11a131512d5273e9cdbca6bcc62cda321e388c2",
  "specDigest": "cf4ba3b0252f8fe306ecd9a15f176767b94f21d159af0474db735ac72a5c5e3b",
  "tasksDigest": "2842fba936193664bf2041b829ed8140171be1b16b3d97f67550a0727b4e7ee7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
