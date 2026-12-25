# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A provider session no longer fails on an event line split by the transport thread's connection log line.
- The Controllers browser test no longer reads the bindings from before Reset when the save answers late.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fix-nightly-2026-12-25",
  "sourcePr": 523,
  "archive": "openspec/changes/archive/2026-12-25-fix-nightly-2026-12-25/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-fix-nightly-2026-12-25/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "6af09010e17a9b129093066b28f4eff55437cd55",
  "acceptanceScenarios": [
    "A provider session no longer fails on an event line split by the transport thread's connection log line.",
    "The Controllers browser test no longer reads the bindings from before Reset when the save answers late."
  ],
  "archiveDigest": "e618be0d6723746a88f08133bcfd3971f667e62fbd4d62380c12fa295a3e9fb6",
  "specDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "tasksDigest": "c7c6d395e17b24ba6fef5b32ae1376d2f5538ec073db85d6fbb5ea00412be2f7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
