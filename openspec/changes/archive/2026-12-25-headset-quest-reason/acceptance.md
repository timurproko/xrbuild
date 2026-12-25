# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With no adb installed and Headset setup's platform-tools step installable, the Run tab shows Install, a Prerequisite chip and a reason saying XR Build finds a Quest with its own adb under Platform.
- Install asks to accept the Android SDK license, installs Headset setup's platform-tools step in the setup progress dialog, and the Quest shows without a restart; without the license nothing installs.
- A Quest that lists as unauthorized shows a warning asking to allow USB debugging, and a cable run is refused with that reason.
- A Quest that is simply not plugged in shows no warning; the status and the Run tooltip still say to plug it in.
- With only Headset setup's Android SDK installed, the panel finds the Quest with that SDK's adb; the platform-tools step's adb wins once installed.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-quest-reason",
  "sourcePr": 559,
  "archive": "openspec/changes/archive/2026-12-25-headset-quest-reason/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-headset-quest-reason/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "aaecf94dd3b9948f4fd434ce7f54d063bcbb3ad4",
  "acceptanceScenarios": [
    "With no adb installed and Headset setup's platform-tools step installable, the Run tab shows Install, a Prerequisite chip and a reason saying XR Build finds a Quest with its own adb under Platform.",
    "Install asks to accept the Android SDK license, installs Headset setup's platform-tools step in the setup progress dialog, and the Quest shows without a restart; without the license nothing installs.",
    "A Quest that lists as unauthorized shows a warning asking to allow USB debugging, and a cable run is refused with that reason.",
    "A Quest that is simply not plugged in shows no warning; the status and the Run tooltip still say to plug it in.",
    "With only Headset setup's Android SDK installed, the panel finds the Quest with that SDK's adb; the platform-tools step's adb wins once installed."
  ],
  "archiveDigest": "18a9ab8aa92f83568bae0b55b5b231506984360a35cfdb69a03faec4826438e3",
  "specDigest": "1bf8e49f724c84336ac8c53fd0c48c4b0413968cf681e03e3ae689d367d7d7d2",
  "tasksDigest": "86fd5d5b6860711eb95e6af3a6c2dcd8ff1f5f0c1a2aba69f39c0e8c7e6d7b05",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
