# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Matching core, workspace and projects reuse the existing panel; another core cannot exit as already running.
- Idle panels quit cleanly; busy panels and foreign programs require Stop and switch, while Keep it running stops nothing.
- A panel that accepted quit receives 30 seconds before fallback; process ownership and creation time are rechecked before stopping it.
- Refused quits and changed or unverifiable port holders remain explicit safe failures, without starting a replacement panel.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "startup-port-conflict",
  "sourcePr": 76,
  "archive": "openspec/changes/archive/2026-11-28-startup-port-conflict/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-28-startup-port-conflict/acceptance.md",
  "finalizedDate": "2026-11-28",
  "specBaseSha": "dfff3874e6e7756162bcb3ab774548492890badf",
  "acceptanceScenarios": [
    "Matching core, workspace and projects reuse the existing panel; another core cannot exit as already running.",
    "Idle panels quit cleanly; busy panels and foreign programs require Stop and switch, while Keep it running stops nothing.",
    "A panel that accepted quit receives 30 seconds before fallback; process ownership and creation time are rechecked before stopping it.",
    "Refused quits and changed or unverifiable port holders remain explicit safe failures, without starting a replacement panel."
  ],
  "archiveDigest": "fa34a3326bfad5497d227aa987f36440c536ee751dd058da56aa845d4bd24513",
  "specDigest": "2d843540208ee8114ca50e56fdcc85e15c7e88f3965475133419d2af28d66f7f",
  "tasksDigest": "4a053d70e36090af0b317378b5ccab282fe35bb4ad070807911a0bae677416ae",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
