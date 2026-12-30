# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Folding or unfolding the Builds list on Build eases the app card through in-between heights with the tab switch's transition.
- Folding or unfolding the Live list on Publish eases the app card the same way, and the Runtime card below follows its edge on every frame.
- With reduced motion, a Builds or Live fold changes the app card's height at once.
- The control-panel spec calls Build's package mode a dropdown in its alignment requirement.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "ease-app-card-list-folds",
  "sourcePr": 732,
  "archive": "openspec/changes/archive/2026-12-30-ease-app-card-list-folds/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-ease-app-card-list-folds/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "c77e67ac3c4410b6662545c63397156afce3ef4e",
  "acceptanceScenarios": [
    "Folding or unfolding the Builds list on Build eases the app card through in-between heights with the tab switch's transition.",
    "Folding or unfolding the Live list on Publish eases the app card the same way, and the Runtime card below follows its edge on every frame.",
    "With reduced motion, a Builds or Live fold changes the app card's height at once.",
    "The control-panel spec calls Build's package mode a dropdown in its alignment requirement."
  ],
  "archiveDigest": "30e0566d5d83f6a5516f3b3b4712f2c2ce56ac4b48f17c60e3dec1e2a3f72da2",
  "specDigest": "5591eb9e82699911f8b329720ebba54040b91c29c257337e2df4b0f79e243333",
  "tasksDigest": "555edd7ebcbe7c2f7abd17917d822f52483b70b5876fc369cb89995cb129ec53",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
