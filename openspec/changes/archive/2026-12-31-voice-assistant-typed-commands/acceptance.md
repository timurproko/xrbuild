# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An app that declares Voice Assistant can be driven by typed commands that are checked before they run.
- An app that does not declare Voice Assistant loads none of it, including Launcher.
- Library settings can hold toggles, several-of choices and headings, and refuse changes to next-start values while an app runs.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "voice-assistant-typed-commands",
  "sourcePr": 755,
  "archive": "openspec/changes/archive/2026-12-31-voice-assistant-typed-commands/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-voice-assistant-typed-commands/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "40a6da61206af4ddb372472e9a8416bdd366468d",
  "acceptanceScenarios": [
    "An app that declares Voice Assistant can be driven by typed commands that are checked before they run.",
    "An app that does not declare Voice Assistant loads none of it, including Launcher.",
    "Library settings can hold toggles, several-of choices and headings, and refuse changes to next-start values while an app runs."
  ],
  "archiveDigest": "1ce8b16c63ab332d8fe04224e070daeef985c9c33e5a25f13d539d9e893044f3",
  "specDigest": "9ae495f24bea7b8bd99c17275f0232515b923f180726f229cbefbaff10aee2ed",
  "tasksDigest": "4a39d692e7c01dc1edb9d3909ec8cd41f6dcc3dce36e08a3f7679377cb5275df",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
