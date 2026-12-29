# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A named failed run retries only reported control-panel files on the pinned current test merge.
- Retry test jobs cannot write checks or save dependency and mesh caches under the default branch.
- Normal CI keeps the same required check and a blank dispatch still runs the full plan.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "adopt-failed-file-ci-retry",
  "sourcePr": 635,
  "archive": "openspec/changes/archive/2026-12-29-adopt-failed-file-ci-retry/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-adopt-failed-file-ci-retry/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "638ca51cbfbf1218840660a04b989bac1af5307f",
  "acceptanceScenarios": [
    "A named failed run retries only reported control-panel files on the pinned current test merge.",
    "Retry test jobs cannot write checks or save dependency and mesh caches under the default branch.",
    "Normal CI keeps the same required check and a blank dispatch still runs the full plan."
  ],
  "archiveDigest": "48c17f8179bd9d91f70d88150ad8aaac13da73d8f0f79322340d02efc91564e3",
  "specDigest": "694700f72525673b2f49e2eb5a1c257abac6c433215fb9498a72003d2319bcb7",
  "tasksDigest": "d298af39c0d89fa2ca4d25dc4396403daabe10bcef9b3c13ade0e6d2a80e7a3c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
