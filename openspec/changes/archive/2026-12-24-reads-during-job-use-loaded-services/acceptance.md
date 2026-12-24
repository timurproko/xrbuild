# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- During a job with a discovery check held, the extension list, an extension's state read, its browser file and the navigation read answer within 1.5 s.
- With no job running, an extension read waits for the running discovery check and answers once it settles.
- An open page polling an extension's state from four places keeps its session while a 20 s discovery check runs during a job.
- Actions that need fresh plugin services still wait for the check and refuse with retry guidance at the deadline.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "reads-during-job-use-loaded-services",
  "sourcePr": 468,
  "archive": "openspec/changes/archive/2026-12-24-reads-during-job-use-loaded-services/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-reads-during-job-use-loaded-services/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "96311a8fea5e1f30c25fb2482ef59ba3ec040ae9",
  "acceptanceScenarios": [
    "During a job with a discovery check held, the extension list, an extension's state read, its browser file and the navigation read answer within 1.5 s.",
    "With no job running, an extension read waits for the running discovery check and answers once it settles.",
    "An open page polling an extension's state from four places keeps its session while a 20 s discovery check runs during a job.",
    "Actions that need fresh plugin services still wait for the check and refuse with retry guidance at the deadline."
  ],
  "archiveDigest": "841a33eda7c72e643fa9ed1224e4fddeebcdc66e35e6e00537fc7e5666db600b",
  "specDigest": "9103a6f134ab9ba0f16483588b8bed46a9c6a473db213740e24deac4673da8df",
  "tasksDigest": "8879b858d2f9da78feaa75935092456ba4bce49fa25cbc28aef932c6e2b5f33a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
