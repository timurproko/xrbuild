# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Each listed test passes on its first attempt, without weakened tests, assertions, timeouts or budgets.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fix-flaky-tests-2027-01-01",
  "sourcePr": 866,
  "archive": "openspec/changes/archive/2027-01-01-fix-flaky-tests-2027-01-01/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-fix-flaky-tests-2027-01-01/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "043b45434d6a8674b7ea387cf1e71eee4a5c3329",
  "acceptanceScenarios": [
    "Each listed test passes on its first attempt, without weakened tests, assertions, timeouts or budgets."
  ],
  "archiveDigest": "4c9fc3cb481588dd23b13e0137dd84c0f9ff3a31a5e2dd4763439301392ab846",
  "specDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "tasksDigest": "97ee62ebd4c5abd54bcb90787d00ef0ddbff6541a6a6d0c0cacde4549694f220",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
