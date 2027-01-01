# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The launcher starts its command inside a fresh kill-on-close job, also when it runs inside another job, and starts nothing if that fails.
- Stop, the owner closing the control pipe, and a killed launcher each end every process of the tree.
- The last stderr line says whether the job is empty; a job still busy after ten seconds exits 122.
- The test covers forking, orphaned grandchildren, Stop, failure codes and nested jobs, and 16 of 16 pass.
- CI and nightly bisect build the launcher only for its test, and a native-only change selects that test.
- Nothing in the panel uses the launcher yet; logon-session access, console streams and the wait on the empty job are not proven by tests.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "dev-launcher",
  "sourcePr": 900,
  "archive": "openspec/changes/archive/2027-01-01-dev-launcher/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-dev-launcher/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "3dfd6146ff95ba545c366b7fdcb7514daec45a06",
  "acceptanceScenarios": [
    "The launcher starts its command inside a fresh kill-on-close job, also when it runs inside another job, and starts nothing if that fails.",
    "Stop, the owner closing the control pipe, and a killed launcher each end every process of the tree.",
    "The last stderr line says whether the job is empty; a job still busy after ten seconds exits 122.",
    "The test covers forking, orphaned grandchildren, Stop, failure codes and nested jobs, and 16 of 16 pass.",
    "CI and nightly bisect build the launcher only for its test, and a native-only change selects that test.",
    "Nothing in the panel uses the launcher yet; logon-session access, console streams and the wait on the empty job are not proven by tests."
  ],
  "archiveDigest": "d0ffc00c3ff042c2b8dc1d6f12c3f397b93d1871959f858f661e7d70c08a5d02",
  "specDigest": "5ec44a2ec87df274750080392bba9d380732f461eeef2e8aa1551a7ba8cf5d9b",
  "tasksDigest": "1a38a033b54232ec0e9866026ecc1fb7c398f827552d1f1d01c77b0d3fa5f640",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
