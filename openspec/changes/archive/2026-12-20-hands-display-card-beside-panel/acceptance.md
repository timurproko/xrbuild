# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- In fullscreen, a side panel that reaches the Display card leaves the card visible to its left, level with the panel's bottom.
- Below a shorter panel, with the panel hidden, or outside fullscreen, the Display card sits in the view's bottom-right corner.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hands-display-card-beside-panel",
  "sourcePr": 312,
  "archive": "openspec/changes/archive/2026-12-20-hands-display-card-beside-panel/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-hands-display-card-beside-panel/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "fd19d4051f9a89310b56a8ffe92b8c3068e1c292",
  "acceptanceScenarios": [
    "In fullscreen, a side panel that reaches the Display card leaves the card visible to its left, level with the panel's bottom.",
    "Below a shorter panel, with the panel hidden, or outside fullscreen, the Display card sits in the view's bottom-right corner."
  ],
  "archiveDigest": "39abad859e8ad833c6c53a8aff10c090003e881ec7632873afa0f550f44ddda7",
  "specDigest": "57c576996728985745d687e41699675be8da94da1b4403be4409503e09a09a98",
  "tasksDigest": "6d67b293ed716f9e6ac2e9c530c89d5f1af12b68b7c0027feb4afd4bb429554f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
