# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Summary-only Update results show no Copy or View job action; Restart is primary and Close is secondary when restart is needed.
- Visible maintenance output retains complete-log copying, Retry where applicable, and primary Close when Restart is absent.
- Hands Grid starts at 0.1 without a stored opacity and preserves saved values, including zero.
- The colour popover hue thumb is centred on its 8 px track without changing Firefox thumb positioning.
- Idle Analytics and running Analytics without metrics both show No data yet.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "restart-dialog-grid-hue-polish",
  "sourcePr": 77,
  "archive": "openspec/changes/archive/2026-11-28-restart-dialog-grid-hue-polish/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-28-restart-dialog-grid-hue-polish/acceptance.md",
  "finalizedDate": "2026-11-28",
  "specBaseSha": "dfff3874e6e7756162bcb3ab774548492890badf",
  "acceptanceScenarios": [
    "Summary-only Update results show no Copy or View job action; Restart is primary and Close is secondary when restart is needed.",
    "Visible maintenance output retains complete-log copying, Retry where applicable, and primary Close when Restart is absent.",
    "Hands Grid starts at 0.1 without a stored opacity and preserves saved values, including zero.",
    "The colour popover hue thumb is centred on its 8 px track without changing Firefox thumb positioning.",
    "Idle Analytics and running Analytics without metrics both show No data yet."
  ],
  "archiveDigest": "85c79e45c58bc96d17b1d70400a713c4acb4647adb45b61cbf3a9fbd7b29978c",
  "specDigest": "cdbb1768c0083c5ae17879a2cedba56b7abcac5ae03eeb2bfe341e85a279ef8d",
  "tasksDigest": "27be166cf6ed7fa78e3e3d64606d9a1b5d42c3ea1a4ad227ee12125315aa34a7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
