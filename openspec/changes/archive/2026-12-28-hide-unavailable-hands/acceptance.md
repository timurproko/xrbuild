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
  "archiveDigest": "6660d442e65435c9fdafc0abc9690a86912c44021f936f16c46f767fedbee60e",
  "specDigest": "1895e275da44d80c36624757edc2dc6b12fa4c6f4e3cdcf62e3f6d47a7438386",
  "tasksDigest": "3e6f48568c2ce1fabf859074f8d5b2b96bc15c15e61e68e41b606212bb00abff",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
