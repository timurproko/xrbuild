# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The 2026-12-26 nightly CI failure on the default branch is repaired, and its failed jobs pass on the fix head without weakened assertions, budgets, timeouts or coverage.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fix-nightly-2026-12-26",
  "sourcePr": 577,
  "archive": "openspec/changes/archive/2026-12-26-fix-nightly-2026-12-26/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-26-fix-nightly-2026-12-26/acceptance.md",
  "finalizedDate": "2026-12-26",
  "specBaseSha": "91934d6a48b3b6c3d7dece94f9d99b10fa75dbe4",
  "acceptanceScenarios": [
    "The 2026-12-26 nightly CI failure on the default branch is repaired, and its failed jobs pass on the fix head without weakened assertions, budgets, timeouts or coverage."
  ],
  "archiveDigest": "f4509043eafde3c496278ae102567159849dbf523df3f7ee512838b291621086",
  "specDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "tasksDigest": "c7c6d395e17b24ba6fef5b32ae1376d2f5538ec073db85d6fbb5ea00412be2f7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
