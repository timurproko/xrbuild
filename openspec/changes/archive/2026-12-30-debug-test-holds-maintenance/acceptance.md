# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- During a Debug test that is still preparing, More shows Restart and Rebuild disabled with Stop the running app first on every page.
- A page opened during a Debug test shows Restart and Rebuild disabled as soon as it loads.
- Update pressed during a Debug test opens no dialog and moves neither repository until the test ends.
- When the test ends, fails or is stopped, Restart and Rebuild become available and a queued Update runs.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-test-holds-maintenance",
  "sourcePr": 718,
  "archive": "openspec/changes/archive/2026-12-30-debug-test-holds-maintenance/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-debug-test-holds-maintenance/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "c77e67ac3c4410b6662545c63397156afce3ef4e",
  "acceptanceScenarios": [
    "During a Debug test that is still preparing, More shows Restart and Rebuild disabled with Stop the running app first on every page.",
    "A page opened during a Debug test shows Restart and Rebuild disabled as soon as it loads.",
    "Update pressed during a Debug test opens no dialog and moves neither repository until the test ends.",
    "When the test ends, fails or is stopped, Restart and Rebuild become available and a queued Update runs."
  ],
  "archiveDigest": "a5313936eb869b30be4ee81d05a4469fda8c065a43b6678829abc36edc36ad55",
  "specDigest": "e28e3557eb698e81bb99f9de1f19ca9923a0c1e59cdc3e102ccc26f2413eac5f",
  "tasksDigest": "ae1dfcfba5979a82fa40a642459428b1b2113d2010536094f22d3fc2c0f2fccb",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
