# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Run, Publish and Build tabs, their fields, action row and lists keep their ids, classes and data attributes.
- A background refresh keeps the focused field and a typed value, and a redraw from saved state shows the saved values.
- Publish and Build are disabled while an app runs and show one notice while a rebuild is pending.
- The design gallery shows the card's run, build, publish and locked states.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "react-workflow-card",
  "sourcePr": 269,
  "archive": "openspec/changes/archive/2026-12-20-react-workflow-card/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-react-workflow-card/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "a5126cfe49cf0c38de3bac3852c8d219a777e7bf",
  "acceptanceScenarios": [
    "The Run, Publish and Build tabs, their fields, action row and lists keep their ids, classes and data attributes.",
    "A background refresh keeps the focused field and a typed value, and a redraw from saved state shows the saved values.",
    "Publish and Build are disabled while an app runs and show one notice while a rebuild is pending.",
    "The design gallery shows the card's run, build, publish and locked states."
  ],
  "archiveDigest": "51fa625761530e4934cf478bafdb3f3abb4a65865dff234095e8783c54617d69",
  "specDigest": "44fd612fb3ffb45473fd985688f3ef02bcfa976258f37a97d80129a9ebda0cd8",
  "tasksDigest": "1dbf9ef6a785b252142534cc9471d6672f8b4d41d94261b1388a9ef319a50f9f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
