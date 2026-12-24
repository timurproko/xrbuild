# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- While the hand timeline is on, each drawn hand's wrist is recorded with its draw start and display target, and each admitted pose's tracker wrist at its capture time.
- The host refuses a page record with a position on a timing kind, none on a wrist kind, a value that is not finite or one beyond 100 m.
- The delay and sync summaries end with the drawn wrist's uneven share, step error and lag, or say why the export has none.
- An export from a host built before wrist records still parses, and its wrist steps line says to use Update, then Rebuild.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "record-drawn-wrist-in-hand-timeline",
  "sourcePr": 469,
  "archive": "openspec/changes/archive/2026-12-24-record-drawn-wrist-in-hand-timeline/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-record-drawn-wrist-in-hand-timeline/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "146508fba60cd99c50ae46fd701dd7d1aadefe08",
  "acceptanceScenarios": [
    "While the hand timeline is on, each drawn hand's wrist is recorded with its draw start and display target, and each admitted pose's tracker wrist at its capture time.",
    "The host refuses a page record with a position on a timing kind, none on a wrist kind, a value that is not finite or one beyond 100 m.",
    "The delay and sync summaries end with the drawn wrist's uneven share, step error and lag, or say why the export has none.",
    "An export from a host built before wrist records still parses, and its wrist steps line says to use Update, then Rebuild."
  ],
  "archiveDigest": "aec411019e406da9c7a103cbdd5561c6f53191f1aa62c7fd7e9bf3d6fabe96a2",
  "specDigest": "f00cf3886a67d1ba072e97cf6f4a6e7c2edaa57060f4781a24ccbbab6519acbb",
  "tasksDigest": "cbad840e53618b507bee481c73f7053edf62b9c88ac478b33cbb152ca3428c8c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
