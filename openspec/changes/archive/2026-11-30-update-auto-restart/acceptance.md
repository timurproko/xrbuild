# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- After a successful Update that needs a restart, an idle panel restarts in place without a dialog.
- Every page header shows a running app's status with Stop and Pause, and the Apps list dot matches it.
- The same workspace plugin build is accepted by another core checkout, and MANO no longer shows invalid.
- Pausing an app, Hands or Debug freezes the last frame at once and resumes on the next press.
- Synthetic hands runs without a tracker and plays the chosen animation clip.
- Cancel in the Rebuild dialog stops a running host rebuild and the job ends as cancelled.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "update-auto-restart",
  "sourcePr": 89,
  "archive": "openspec/changes/archive/2026-11-30-update-auto-restart/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-30-update-auto-restart/acceptance.md",
  "finalizedDate": "2026-11-30",
  "specBaseSha": "f3662576e6c41b0be9b721d7c5f1d9f32a1cf1e0",
  "acceptanceScenarios": [
    "After a successful Update that needs a restart, an idle panel restarts in place without a dialog.",
    "Every page header shows a running app's status with Stop and Pause, and the Apps list dot matches it.",
    "The same workspace plugin build is accepted by another core checkout, and MANO no longer shows invalid.",
    "Pausing an app, Hands or Debug freezes the last frame at once and resumes on the next press.",
    "Synthetic hands runs without a tracker and plays the chosen animation clip.",
    "Cancel in the Rebuild dialog stops a running host rebuild and the job ends as cancelled."
  ],
  "archiveDigest": "0f2cf1240cf7d29ffa23fad3dcf08ddea711782572e6f517ac6c7fb4c8ca4859",
  "specDigest": "3e80bb715c41472aa5216207226be926ed616b3a1cff42d594415956a570fc0b",
  "tasksDigest": "67367872ba6302efcdafc468ea76ae134731b57788ad6ea540ae3b71b15a9400",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
