# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Folding or unfolding the Runtime or App card passes through in-between heights with the tab switch's transition and ends at the card's natural height.
- What sits below a folding card follows its edge on every frame, and a second press mid-fold turns back from the current height.
- Reduced motion folds and unfolds the Runtime and App cards straight to their new height.
- The Build Fullscreen requirement places Fullscreen in General, with no Build toggle beside the package mode dropdown.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "settings-card-fold-motion",
  "sourcePr": 703,
  "archive": "openspec/changes/archive/2026-12-30-settings-card-fold-motion/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-settings-card-fold-motion/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "62c83cc6b303c9a1e7d8cee99e412816f2cd5a32",
  "acceptanceScenarios": [
    "Folding or unfolding the Runtime or App card passes through in-between heights with the tab switch's transition and ends at the card's natural height.",
    "What sits below a folding card follows its edge on every frame, and a second press mid-fold turns back from the current height.",
    "Reduced motion folds and unfolds the Runtime and App cards straight to their new height.",
    "The Build Fullscreen requirement places Fullscreen in General, with no Build toggle beside the package mode dropdown."
  ],
  "archiveDigest": "c169fd245e36bb9a31fa07e1db3f5fe1e2a60a059a640452d888267e4abd6e8f",
  "specDigest": "9f547999aa7c56280aabd22acf41d266b567735ee999fc7c709a877185f97207",
  "tasksDigest": "2ef06bef12ffda3804ab4327d5b99d4d3999145d771c64e5a556fab2ddb629e7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
