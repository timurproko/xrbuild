# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A check records only after the app's hand tracking runs, keeping the app open while the tracker prepares its hand models.
- A tracker that needs setup or fails ends the check with the tracker's reason in the log.
- A hand timeline check whose tracking ran 15 s or more after the start restarts the app once and records from the new start.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "wait-for-hand-tracking-pc-check",
  "sourcePr": 453,
  "archive": "openspec/changes/archive/2026-12-23-wait-for-hand-tracking-pc-check/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-wait-for-hand-tracking-pc-check/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "63641cee5a2b589e9344c57c10eab1d815b56adf",
  "acceptanceScenarios": [
    "A check records only after the app's hand tracking runs, keeping the app open while the tracker prepares its hand models.",
    "A tracker that needs setup or fails ends the check with the tracker's reason in the log.",
    "A hand timeline check whose tracking ran 15 s or more after the start restarts the app once and records from the new start."
  ],
  "archiveDigest": "4f4acc737f65abe05a3d9ce8bd354fb64983959491dd882dc830b9d7bf1e101f",
  "specDigest": "505275de9d3b3bcc526624695214c9ca22c4887fa7a01cd6fc92181942dcc612",
  "tasksDigest": "8f4658d7288093ee28a2f2f4c875922cc141efc56bc52ccae8ef4c9ae57981ba",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
