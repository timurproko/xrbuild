# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A new or renamed Run preset whose name has no visible character is refused, while a stored one still loads and can be renamed.
- A library edit performs the action it checked, even when the caller changes its edit object while the call waits.
- A recreated app folder's Run settings refusal names the document path, and Settings offers Reset Run settings for it.
- Reset needs the replaced-app confirmation and a stopped app, and removes only another folder's Run documents, never this folder's.
- A successful Debug library change sends run-settings-changed, so open pages read Run settings again before the next Run.
- Publish refuses a destination that is not set up before it admits Run settings, so no stale-settings refusal hides it.
- Choosing Debug layouts after none saves the overlay Off first, and emptying them retries Off when the local revision moved.
- The Run presets icon is disabled with a reason while the app runs, and Run with hand timeline follows the Start blocker.
- After Save preset only a queued value edit skips the Apply, and a stale Apply after another client's write is ignored.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "run-preset-followups",
  "sourcePr": 240,
  "archive": "openspec/changes/archive/2026-12-17-run-preset-followups/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-17-run-preset-followups/acceptance.md",
  "finalizedDate": "2026-12-17",
  "specBaseSha": "20019c33b7313b8b8544f72adb6f7b341ad3dcc1",
  "acceptanceScenarios": [
    "A new or renamed Run preset whose name has no visible character is refused, while a stored one still loads and can be renamed.",
    "A library edit performs the action it checked, even when the caller changes its edit object while the call waits.",
    "A recreated app folder's Run settings refusal names the document path, and Settings offers Reset Run settings for it.",
    "Reset needs the replaced-app confirmation and a stopped app, and removes only another folder's Run documents, never this folder's.",
    "A successful Debug library change sends run-settings-changed, so open pages read Run settings again before the next Run.",
    "Publish refuses a destination that is not set up before it admits Run settings, so no stale-settings refusal hides it.",
    "Choosing Debug layouts after none saves the overlay Off first, and emptying them retries Off when the local revision moved.",
    "The Run presets icon is disabled with a reason while the app runs, and Run with hand timeline follows the Start blocker.",
    "After Save preset only a queued value edit skips the Apply, and a stale Apply after another client's write is ignored."
  ],
  "archiveDigest": "8944f3087393ca30c27008fe0f067ad4e19d468113b536e78ea472741c99ca86",
  "specDigest": "547c0d31566a30bafd8b12bf6c5807cd3a64186365fbae2ab37d7d3fc86471b5",
  "tasksDigest": "b3987d9c226c56757cd9ffc203d1e1967497fd911f13ef7b40fd541cba46ad7a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
