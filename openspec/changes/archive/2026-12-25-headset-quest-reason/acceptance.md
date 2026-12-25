# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With no adb installed by Headset setup, the Run tab warns under Platform that XR Build needs its own adb and says to install Android platform-tools from Setup on the Build tab.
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
  "specBaseSha": "879527a31488dfd300563a6f735a5c369ab1e2ba",
  "acceptanceScenarios": [
    "With no adb installed by Headset setup, the Run tab warns under Platform that XR Build needs its own adb and says to install Android platform-tools from Setup on the Build tab.",
    "A Quest that lists as unauthorized shows a warning asking to allow USB debugging, and a cable run is refused with that reason.",
    "A Quest that is simply not plugged in shows no warning; the status and the Run tooltip still say to plug it in.",
    "With only Headset setup's Android SDK installed, the panel finds the Quest with that SDK's adb; the platform-tools step's adb wins once installed."
  ],
  "archiveDigest": "b12c1cf637a6b5502344d61357582752e29d649d53f190881682b1c22c269ac0",
  "specDigest": "e078ef6a084a436c0315a81f8ca05286b628b6bcc0d7397a57c3ffd5b4a57cad",
  "tasksDigest": "533461dc37c35ca309a46ca7324dd969ed00ca1ae0b82c41c2c42ba1f14bb754",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
