# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Debug and the command line select from the same twenty checks and fifty-seven parts.
- The test dialog records answers and offers Stop without placing raw logs in the test workspace.
- Report references name a specific finalized file, and a mismatched report is refused instead of replaced.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "run-debug-tests",
  "sourcePr": 666,
  "archive": "openspec/changes/archive/2026-12-29-run-debug-tests/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-run-debug-tests/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "092790416125120b39493f17b8bd6aa6179e18a7",
  "acceptanceScenarios": [
    "Debug and the command line select from the same twenty checks and fifty-seven parts.",
    "The test dialog records answers and offers Stop without placing raw logs in the test workspace.",
    "Report references name a specific finalized file, and a mismatched report is refused instead of replaced."
  ],
  "archiveDigest": "5d780530ca842c36fbf88eb9e16f5e171356d90961084448369fe06237136069",
  "specDigest": "95a2ad15aa5c533a550a3553ced3233ae18fa34f17a642687f5a18828a3def09",
  "tasksDigest": "60d4bc64bd6d2ce15ebd958f72825fceca84dc85b59039fba979b5fc2a04fa19",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
