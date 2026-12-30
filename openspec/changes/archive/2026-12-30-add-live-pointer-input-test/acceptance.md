# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Headset group in Debug Tests lists Live Pointer and Input with three steps and plain Prerequisites.
- Each live change reaches the running app without Stop and is asked about right after it is made.
- After Stop the report says whether the saved Input, Controller models, Hand ray and Pointer values changed and whether the temporary settings are gone.
- Any step selected by itself prepares its own copy and launch.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-live-pointer-input-test",
  "sourcePr": 684,
  "archive": "openspec/changes/archive/2026-12-30-add-live-pointer-input-test/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-add-live-pointer-input-test/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "e8abb54b704605bb5d7f38f93ffd4ef99e86cd18",
  "acceptanceScenarios": [
    "The Headset group in Debug Tests lists Live Pointer and Input with three steps and plain Prerequisites.",
    "Each live change reaches the running app without Stop and is asked about right after it is made.",
    "After Stop the report says whether the saved Input, Controller models, Hand ray and Pointer values changed and whether the temporary settings are gone.",
    "Any step selected by itself prepares its own copy and launch."
  ],
  "archiveDigest": "c6f44eaed5c58ccd1b331f4d6543c0388214292ecd0b800bf9e3b03566d91343",
  "specDigest": "4c7081c3975cd1cf8a8ccf25ebfb1327cd127f41a840c1b2903077a36514aa73",
  "tasksDigest": "388e680a2aba650453fde8db64121cbb1185ee7b3495a4724bcb33ce84d717b8",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
