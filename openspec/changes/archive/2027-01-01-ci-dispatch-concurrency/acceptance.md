# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A branch dispatch uses a different concurrency group from the pull request on the same branch.
- Only attempt 1 cancels an in-progress run in its group; reruns do not cancel another run.
- Default-branch events keep a unique concurrency group for each run.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "ci-dispatch-concurrency",
  "sourcePr": 810,
  "archive": "openspec/changes/archive/2027-01-01-ci-dispatch-concurrency/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-ci-dispatch-concurrency/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "45f3562c81d143dfec6bd1dc3828e89cd6bc9a3b",
  "acceptanceScenarios": [
    "A branch dispatch uses a different concurrency group from the pull request on the same branch.",
    "Only attempt 1 cancels an in-progress run in its group; reruns do not cancel another run.",
    "Default-branch events keep a unique concurrency group for each run."
  ],
  "archiveDigest": "f34c517efaaa42a44d897cb22e5e4a2ec6792bf768a356c989f3e1ef82eb50fa",
  "specDigest": "c2c0b01617fdbb1982cc421962dc813b6a9525639d3220bd50b450b77047e217",
  "tasksDigest": "96bdf8bc235ad76f4a0de6d136bf6a54f60b77659a4376ee70c697537e2b0fcd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
