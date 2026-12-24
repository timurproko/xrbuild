# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A ready pull request that changes only docs/ runs no control-panel group, the smoke list does not run, and CI required passes.
- A ready pull request that changes package.json runs every planned job with its full set.
- A pull request whose run fails in one control-panel file and a fix is pushed runs that file, the files the fix reaches and the smoke list.
- A ready pull request that adds a new change folder under openspec/changes/ runs no test job and CI required fails.
- The delivery bot archives the change and pushes its finalization commit, and the new head runs its planned jobs with CI required reporting their result.
- A push to main whose tree is the tree the pull request run passed skips the heavy jobs and CI required reports the skip.
- A failed lookup of the merged pull request or its run plans more tests and does not skip the heavy jobs.
- A test in one control-panel group fails on a ready pull request, the other groups still finish and CI required fails.
- The planner plans the control-panel job to run but it reports skipped, and CI required fails and names the job.
- The scheduled run completes and a merged footprint map is uploaded for the planner to read.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "xrbuild-adopt-planner",
  "sourcePr": 497,
  "archive": "openspec/changes/archive/2026-12-24-xrbuild-adopt-planner/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-xrbuild-adopt-planner/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "f26bfc2bca474d3cfd7679051dcb156fd5fe4edd",
  "acceptanceScenarios": [
    "A ready pull request that changes only docs/ runs no control-panel group, the smoke list does not run, and CI required passes.",
    "A ready pull request that changes package.json runs every planned job with its full set.",
    "A pull request whose run fails in one control-panel file and a fix is pushed runs that file, the files the fix reaches and the smoke list.",
    "A ready pull request that adds a new change folder under openspec/changes/ runs no test job and CI required fails.",
    "The delivery bot archives the change and pushes its finalization commit, and the new head runs its planned jobs with CI required reporting their result.",
    "A push to main whose tree is the tree the pull request run passed skips the heavy jobs and CI required reports the skip.",
    "A failed lookup of the merged pull request or its run plans more tests and does not skip the heavy jobs.",
    "A test in one control-panel group fails on a ready pull request, the other groups still finish and CI required fails.",
    "The planner plans the control-panel job to run but it reports skipped, and CI required fails and names the job.",
    "The scheduled run completes and a merged footprint map is uploaded for the planner to read."
  ],
  "archiveDigest": "c37317783f88f120ee64444e591949a6ae55b26b0842fc8161f3ba24d033fe39",
  "specDigest": "a3f5ee1ca8423d81f729fea99337cbb5e39132ff44306b7d0627e405ba9b9bef",
  "tasksDigest": "018cd01cf247711b5a2be20ba4367cb334e131592be46d40304563d344f871e0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
