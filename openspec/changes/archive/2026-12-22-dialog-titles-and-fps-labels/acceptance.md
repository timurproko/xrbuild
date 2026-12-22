# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The startup dialog shows Starting (1/4) to Starting (4/4) while it checks, installs, starts and opens the panel.
- The line under the startup dialog title names the current step and no longer repeats the title.
- The port question and the closing of another program keep their own startup dialog titles.
- Render's Adaptive FPS row shows Render, fps, Tracking, fps and Rate step, fps in that order, each label on one line in a 1000 px window.
- A running package build's dialog reads Building (1/4) to Building (4/4), with its subtitle unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "dialog-titles-and-fps-labels",
  "sourcePr": 384,
  "archive": "openspec/changes/archive/2026-12-22-dialog-titles-and-fps-labels/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-dialog-titles-and-fps-labels/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "97c475395d20d54eb64c1c72ff03b4fe171ed7b6",
  "acceptanceScenarios": [
    "The startup dialog shows Starting (1/4) to Starting (4/4) while it checks, installs, starts and opens the panel.",
    "The line under the startup dialog title names the current step and no longer repeats the title.",
    "The port question and the closing of another program keep their own startup dialog titles.",
    "Render's Adaptive FPS row shows Render, fps, Tracking, fps and Rate step, fps in that order, each label on one line in a 1000 px window.",
    "A running package build's dialog reads Building (1/4) to Building (4/4), with its subtitle unchanged."
  ],
  "archiveDigest": "517b51fdc5c1b5b934694849699ca2cc5dfcc3e46c5d66fd98a4fa20ce417db3",
  "specDigest": "28157efff632dba4ca36166b5acb6a7a5d02f3620aedd093c0d4da7b135100da",
  "tasksDigest": "f11415d2d31a8cb62229ec963ab77f0b6fbe3f4523b10f6a320c160d471f98c9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
