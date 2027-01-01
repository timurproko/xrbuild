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
  "specBaseSha": "b5f28d438fbe4aeaa58931a207774fd182cf6b43",
  "acceptanceScenarios": [
    "An app that declares Voice Assistant can be driven by typed commands that are checked before they run.",
    "An app that does not declare Voice Assistant loads none of it, including Launcher.",
    "Library settings can hold toggles, several-of choices and headings, and refuse changes to next-start values while an app runs."
  ],
  "archiveDigest": "826f4a1b17012e8b08033224d7b5f746fdb4357d06f467f5c5baadd487e2b60e",
  "specDigest": "740375e2824bf4b1c218a43e25c148113d8767f5b115d81dae31215ca4e9f933",
  "tasksDigest": "e7a90be013eba89ddfed8f7043345e4bf4dbb103f3ea196904bcdca719d5fe7e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
