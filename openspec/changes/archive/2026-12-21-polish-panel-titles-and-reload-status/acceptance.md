# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Expanding with Hands first puts Hands in the card title and labels Runtime above its own fields.
- The status bar shows Reloading during the handoff but never shows a Restart badge. More offers manual Restart only when needed.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "polish-panel-titles-and-reload-status",
  "sourcePr": 334,
  "archive": "openspec/changes/archive/2026-12-21-polish-panel-titles-and-reload-status/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-21-polish-panel-titles-and-reload-status/acceptance.md",
  "finalizedDate": "2026-12-21",
  "specBaseSha": "72f815227f1bed38f3b305dd4959b4db60a35518",
  "acceptanceScenarios": [
    "Expanding with Hands first puts Hands in the card title and labels Runtime above its own fields.",
    "The status bar shows Reloading during the handoff but never shows a Restart badge. More offers manual Restart only when needed."
  ],
  "archiveDigest": "fad304e2ea03b44454ccd66d46aaf7b4b254e378cd40d49bc79fcb4f4a46e364",
  "specDigest": "edfede43d7d6bf3c2c267e90dfec52c55db7a29a40f5d390c293a3d9afa97d58",
  "tasksDigest": "71461d991d8dbf9e0fc196ad01fafad11c70a920c62d3f1c84d3bc1b3a2ada88",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
