# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Saving a preset the running app shows changes the app's overlay within a second, with no restart.
- Saving another preset, editing the board without saving a preset or changing only the Overlay options leaves the app's cards mounted.
- An app started with the overlay off shows no overlay after a save.
- A save that would take the app past 64 cards leaves its overlay as it was, and the panel log says why.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "saved-debug-presets-live",
  "sourcePr": 534,
  "archive": "openspec/changes/archive/2026-12-25-saved-debug-presets-live/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-saved-debug-presets-live/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "e71643172107ae741b3777bb29d840ef9adf84ce",
  "acceptanceScenarios": [
    "Saving a preset the running app shows changes the app's overlay within a second, with no restart.",
    "Saving another preset, editing the board without saving a preset or changing only the Overlay options leaves the app's cards mounted.",
    "An app started with the overlay off shows no overlay after a save.",
    "A save that would take the app past 64 cards leaves its overlay as it was, and the panel log says why."
  ],
  "archiveDigest": "398bf3b80dd8eac9ed8dbc5301ff0ab1e98d869084f7e704ffe8444c73f50092",
  "specDigest": "a827ecc1571f13cc2578be6166fc3d315b6c5ef7be155108c00f5eaa0e672d28",
  "tasksDigest": "8a2bac20754183afd7051446317354de875dc21f4493a8ea4073e642ad2bc9d5",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
