# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A pull request that adds an unarchived OpenSpec change runs only its light jobs and fails CI required with the finalize message
- A push to main whose tree already passed on its merged pull request skips the Node, control-panel and embedded jobs
- The ci-lanes workflow runs only when dispatched, with the native lane or a list of test files
- The OpenSpec check still runs when the name guard fails

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "xrbuild-ci-quick-wins",
  "sourcePr": 462,
  "archive": "openspec/changes/archive/2026-12-23-xrbuild-ci-quick-wins/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-xrbuild-ci-quick-wins/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "6e56afca99178b4ef60f08c558cc729d91277e02",
  "acceptanceScenarios": [
    "A pull request that adds an unarchived OpenSpec change runs only its light jobs and fails CI required with the finalize message",
    "A push to main whose tree already passed on its merged pull request skips the Node, control-panel and embedded jobs",
    "The ci-lanes workflow runs only when dispatched, with the native lane or a list of test files",
    "The OpenSpec check still runs when the name guard fails"
  ],
  "archiveDigest": "7a8d0e46e9e9f990003fbf1de93ebf27f24a06756f5c94853c13aa9c3cec2706",
  "specDigest": "82a8fc271190f2658b85035c335147df48e0fbb6e227e268876c314df9023a80",
  "tasksDigest": "b3119ea9551d4f50ee14c6ac0010f6c93d80111c91cbcd13a3527927f28463fe",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
