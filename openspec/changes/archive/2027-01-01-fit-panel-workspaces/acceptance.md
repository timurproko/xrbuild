# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Settings and Plugins fit a 420 px window, stack at 757 px, and keep both columns visible at 758 px.
- An Apps sidebar dragged to 400 px fits at 800 px and 758 px and returns to 400 px when the window widens.
- The complete Hands and Debug run statuses stay inside their controls without overlapping neighboring controls at 420 px.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fit-panel-workspaces",
  "sourcePr": 823,
  "archive": "openspec/changes/archive/2027-01-01-fit-panel-workspaces/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-fit-panel-workspaces/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "fcef2f646a0fc21206bc74b673d393b6471dfea1",
  "acceptanceScenarios": [
    "Settings and Plugins fit a 420 px window, stack at 757 px, and keep both columns visible at 758 px.",
    "An Apps sidebar dragged to 400 px fits at 800 px and 758 px and returns to 400 px when the window widens.",
    "The complete Hands and Debug run statuses stay inside their controls without overlapping neighboring controls at 420 px."
  ],
  "archiveDigest": "29c78d4ce2b4206ef3113c8fa4e896b2c51157996f366655ada2ce156629235f",
  "specDigest": "73e5a02ed5ecd8a4f01f9a35b905bbb8a80f5197c0c4b454681281e4a3b61c07",
  "tasksDigest": "d6dd2882eda38f2818def93377a512fe39fd0e1607bd47625984b361070081ab",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
