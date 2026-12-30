# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Debug and the command line select from the same 21 checks and 58 parts.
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
  "specBaseSha": "93c0ab10978a50042bf080197c95026005fa3d86",
  "acceptanceScenarios": [
    "Debug and the command line select from the same 21 checks and 58 parts.",
    "The test dialog records answers and offers Stop without placing raw logs in the test workspace.",
    "Report references name a specific finalized file, and a mismatched report is refused instead of replaced."
  ],
  "archiveDigest": "eb095e30f9b64c2532e6e215414c2389d55c9ffe81c1eef4220dab344478c738",
  "specDigest": "e0e872b867966d75405a0665a7e7795c60a00917e24a5b557e6c1f41254fbc0d",
  "tasksDigest": "60d4bc64bd6d2ce15ebd958f72825fceca84dc85b59039fba979b5fc2a04fa19",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
