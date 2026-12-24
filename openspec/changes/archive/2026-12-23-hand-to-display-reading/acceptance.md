# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Performance card shows Hand to display after Hand latency, green at 60 ms or less and red at 100 ms or more.
- Hand to display shows a dash while the host gives no measured display delay.
- The Performance card shows Hand drops, the times in the last minute a tracked hand returned within the 400 ms hold.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hand-to-display-reading",
  "sourcePr": 449,
  "archive": "openspec/changes/archive/2026-12-23-hand-to-display-reading/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-hand-to-display-reading/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "7c36a9843e0e41044404e725023e932eb68f6ca0",
  "acceptanceScenarios": [
    "The Performance card shows Hand to display after Hand latency, green at 60 ms or less and red at 100 ms or more.",
    "Hand to display shows a dash while the host gives no measured display delay.",
    "The Performance card shows Hand drops, the times in the last minute a tracked hand returned within the 400 ms hold."
  ],
  "archiveDigest": "061ade42b53c68126ff32c1a64f55b249dab829e565e4ed32a8b494d14bbc57f",
  "specDigest": "620ed095c33062e0fd48c2b9ad5f150a2032c863ce98d779cb0ec793bc02e568",
  "tasksDigest": "30df9a77288699d6f665cdc3edaebfd53a42b89269d4fde521cbe1f676147065",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
