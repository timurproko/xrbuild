# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- On Browser, Run's Input lists Mouse and Keyboard only, and a saved Hands stays saved for Desktop.
- Play on Browser with a saved native-only Hands opens the preview with no error dialog and logs why once.
- Publishing with a missing hand tracker, Build, Export and a deleted Hands preset are still refused.
- More shows Restart and Rebuild disabled while an app runs, and Rebuild disabled while a Rebuild runs.
- The locked Platform tabs show no tooltip while an app runs or starts.
- Unticking Recordings under Panels hides the header Record button, and ticking it shows it again.
- Every job title the panel creates starts with a capital letter.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hide-unavailable-hands",
  "sourcePr": 585,
  "archive": "openspec/changes/archive/2026-12-28-hide-unavailable-hands/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-28-hide-unavailable-hands/acceptance.md",
  "finalizedDate": "2026-12-28",
  "specBaseSha": "2b1c1cd196c23984c7f911897ebb69f911fcc5d4",
  "acceptanceScenarios": [
    "On Browser, Run's Input lists Mouse and Keyboard only, and a saved Hands stays saved for Desktop.",
    "Play on Browser with a saved native-only Hands opens the preview with no error dialog and logs why once.",
    "Publishing with a missing hand tracker, Build, Export and a deleted Hands preset are still refused.",
    "More shows Restart and Rebuild disabled while an app runs, and Rebuild disabled while a Rebuild runs.",
    "The locked Platform tabs show no tooltip while an app runs or starts.",
    "Unticking Recordings under Panels hides the header Record button, and ticking it shows it again.",
    "Every job title the panel creates starts with a capital letter."
  ],
  "archiveDigest": "670ad099d3f4023a42ccdd3f34d2858cb756b12831c060c811d1eae1f88d3750",
  "specDigest": "12c9e9760a3969c0878bff1b7eb293e1a9ef494c629234ab35b6e05380d2c87c",
  "tasksDigest": "d0b0447aedb4b00fb3112e1302977167c49ff2933028b00dacce4ed5bb1ce72b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
