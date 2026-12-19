# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- No restart opens a dialog; the status bar shows Reloading automatically.
- Controls that send to the panel wait with a tooltip and send nothing while it is away.
- Unchanged pages keep their document; other pages reload with scroll, focus and typed text restored.
- A failed or over-30-second restart shows a notice with Restart and Close; a running app still asks first.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "quiet-panel-restart",
  "sourcePr": 264,
  "archive": "openspec/changes/archive/2026-12-19-quiet-panel-restart/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-quiet-panel-restart/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "bbd778d2f89080fa86caa47b3b0e8b3f379f3f18",
  "acceptanceScenarios": [
    "No restart opens a dialog; the status bar shows Reloading automatically.",
    "Controls that send to the panel wait with a tooltip and send nothing while it is away.",
    "Unchanged pages keep their document; other pages reload with scroll, focus and typed text restored.",
    "A failed or over-30-second restart shows a notice with Restart and Close; a running app still asks first."
  ],
  "archiveDigest": "7426d80830d94ab759127c2968a21abba573c12e201789071b16beb606af89df",
  "specDigest": "56f698b2e0fe0028062831347141b4dd09063a09a151fbb16bb9a56c86ea6a2e",
  "tasksDigest": "6af467705d24f31f98e24a2901f2701bc67f42339b2d4aaa19569b0e3037910d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
