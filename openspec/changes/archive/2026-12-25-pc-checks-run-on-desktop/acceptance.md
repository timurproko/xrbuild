# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A check on an app whose Run platform is Headset or Browser runs it on Desktop and saves the original platform again when the check ends, whether it finished or stopped.
- A Run platform chosen in the panel during a check stays as chosen, and the log says so.
- Ctrl+C or closing the window during a check saves the original Run platform before the script ends.
- A panel that refuses the switch to Desktop stops the check with its answer before the app starts.
- A stopped check ends its window with the reason and the log's path and opens Explorer only after Enter; a finished check opens it at once.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "pc-checks-run-on-desktop",
  "sourcePr": 537,
  "archive": "openspec/changes/archive/2026-12-25-pc-checks-run-on-desktop/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-pc-checks-run-on-desktop/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "e71643172107ae741b3777bb29d840ef9adf84ce",
  "acceptanceScenarios": [
    "A check on an app whose Run platform is Headset or Browser runs it on Desktop and saves the original platform again when the check ends, whether it finished or stopped.",
    "A Run platform chosen in the panel during a check stays as chosen, and the log says so.",
    "Ctrl+C or closing the window during a check saves the original Run platform before the script ends.",
    "A panel that refuses the switch to Desktop stops the check with its answer before the app starts.",
    "A stopped check ends its window with the reason and the log's path and opens Explorer only after Enter; a finished check opens it at once."
  ],
  "archiveDigest": "a6e67d1f54bd80f057f29a26bb9573fcfa8daa017cd0beca8ae3d9aa2cc3abdb",
  "specDigest": "bce391f7b4d3529d24d7998104ac521f5e1a2546c598b15f9fca6c56e9377c1c",
  "tasksDigest": "41993bbad8260c4ff4efeaf844e2b469d20124eda72140b07cc02e3a64b88f82",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
