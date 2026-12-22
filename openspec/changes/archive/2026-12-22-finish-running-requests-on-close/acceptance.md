# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A Run settings save whose page disconnected is written before the panel closes its services and before close reports the panel closed.
- A request still running at the shutdown limit no longer holds shutdown, and the panel log says that work in progress did not finish.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "finish-running-requests-on-close",
  "sourcePr": 366,
  "archive": "openspec/changes/archive/2026-12-22-finish-running-requests-on-close/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-finish-running-requests-on-close/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "cc386a04425283f5e7e353fc422978942a9e3304",
  "acceptanceScenarios": [
    "A Run settings save whose page disconnected is written before the panel closes its services and before close reports the panel closed.",
    "A request still running at the shutdown limit no longer holds shutdown, and the panel log says that work in progress did not finish."
  ],
  "archiveDigest": "780e21687db81649a5a92c7abbf4a36dfdf98e49b4c027245a25ff62b85a50c7",
  "specDigest": "d80f928cdd100a606a5d569a39bc6cae868eaeaeed8644911260f73a903b3de4",
  "tasksDigest": "ce82e0e0d21cad35a25dff5c0d93b71863b16b2d4f92a30acca022e448bd819b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
