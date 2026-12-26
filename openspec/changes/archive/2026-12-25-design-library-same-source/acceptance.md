# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Every Design library page imports the component or app view it shows; no page keeps its own copy of app markup.
- The Controller map sample shows the Display card with Left and Right tabs, drawn by the same Settings card the Run settings use.
- The sidebar lists 80 pages: 8 under Tokens, 54 under Components and 18 under Samples.
- A browser test fails when an exported component has no page whose Usage imports it or a declared token is missing from the Tokens pages.
- The type check covers the library pages against the components and the app modules they import.
- The panel's own views draw the same markup as before the change.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "design-library-same-source",
  "sourcePr": 567,
  "archive": "openspec/changes/archive/2026-12-25-design-library-same-source/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-design-library-same-source/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "7e78124db26adcd24bccd2b076ca2a1a662c70a1",
  "acceptanceScenarios": [
    "Every Design library page imports the component or app view it shows; no page keeps its own copy of app markup.",
    "The Controller map sample shows the Display card with Left and Right tabs, drawn by the same Settings card the Run settings use.",
    "The sidebar lists 80 pages: 8 under Tokens, 54 under Components and 18 under Samples.",
    "A browser test fails when an exported component has no page whose Usage imports it or a declared token is missing from the Tokens pages.",
    "The type check covers the library pages against the components and the app modules they import.",
    "The panel's own views draw the same markup as before the change."
  ],
  "archiveDigest": "7e00aa524ee62e7523f4f884c4e114a8e5b52f071282eda7a7987ece4f4c5b21",
  "specDigest": "437651eaba120fc0d2d2cda3be2f72d3771fe8882b37a50af6e1fba27a6815f0",
  "tasksDigest": "fabf1caabd165be8a66493e746bac8fea13e58b5ae65a2ecf5564dc3d4eda373",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
