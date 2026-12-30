# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The CI dispatch form offers no failed run ID, and a manual dispatch still plans every job and records footprints.
- The documented retry is Re-run all jobs on the failed pull request run, on the unchanged head against current main.
- The guide names the reported-file selection, the merge verification, the job-log evidence fallback and each refusal.
- The required check keeps the name CI required, and branch rules and the Delivery check are unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "retry-ci-by-native-rerun",
  "sourcePr": 709,
  "archive": "openspec/changes/archive/2026-12-30-retry-ci-by-native-rerun/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-retry-ci-by-native-rerun/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "f61dae4e0eb770780c87b9165a03eedbe7b9f01f",
  "acceptanceScenarios": [
    "The CI dispatch form offers no failed run ID, and a manual dispatch still plans every job and records footprints.",
    "The documented retry is Re-run all jobs on the failed pull request run, on the unchanged head against current main.",
    "The guide names the reported-file selection, the merge verification, the job-log evidence fallback and each refusal.",
    "The required check keeps the name CI required, and branch rules and the Delivery check are unchanged."
  ],
  "archiveDigest": "a762003dc9f773550536e5759741cbf846cb9413290d1392f44a1e6c06d7da34",
  "specDigest": "d5c9968fc5f037be87923e36a010be37140cffa6df62387483b1e7134e47d1bc",
  "tasksDigest": "c0e8a535dcb8d3f480aa9a8b26b1fd70468bb9a7b500864bc4448edee1e6e213",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
