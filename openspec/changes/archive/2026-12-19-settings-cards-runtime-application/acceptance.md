# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A switch without side labels shows On when checked and Off when unchecked, and Camera Projection keeps Orthographic and Perspective.
- The upper settings card is titled Runtime and keeps its saved tab order, remembered tab and fold.
- Adaptive FPS shows in the Render section on desktop and still saves the app's frame governor choice.
- Application folds to tabs of its sections and remembers its own tab, fold and order apart from Runtime.
- An app's appSettingSections groups its settings into named sections after General, and manifest validation refuses an invalid list.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "settings-cards-runtime-application",
  "sourcePr": 257,
  "archive": "openspec/changes/archive/2026-12-19-settings-cards-runtime-application/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-settings-cards-runtime-application/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "c9b5496d88e428377bafe21919eb126ee9f8647b",
  "acceptanceScenarios": [
    "A switch without side labels shows On when checked and Off when unchecked, and Camera Projection keeps Orthographic and Perspective.",
    "The upper settings card is titled Runtime and keeps its saved tab order, remembered tab and fold.",
    "Adaptive FPS shows in the Render section on desktop and still saves the app's frame governor choice.",
    "Application folds to tabs of its sections and remembers its own tab, fold and order apart from Runtime.",
    "An app's appSettingSections groups its settings into named sections after General, and manifest validation refuses an invalid list."
  ],
  "archiveDigest": "caaf247cd4025fe90340f978212e1977d7850741c0b80bae0d025715b2e9191a",
  "specDigest": "625cab0beda420d066bd3ee4ae41c561beb48f486c1a66a064f3ef9f04865091",
  "tasksDigest": "fb377ac6b5d446b3f762f004d8aefd8da27b79a769d3660c9133835385bed727",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
