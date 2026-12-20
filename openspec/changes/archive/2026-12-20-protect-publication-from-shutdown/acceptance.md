# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Confirmed Restart and Quit refuse queued or running publications and leave the job and panel alone.
- An accepted shutdown refuses new publication jobs, including a request already preparing a project.
- The status bar explains why Restart is unavailable and restores it when the last active publication ends.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "protect-publication-from-shutdown",
  "sourcePr": 270,
  "archive": "openspec/changes/archive/2026-12-20-protect-publication-from-shutdown/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-protect-publication-from-shutdown/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "b5fda29bec0c3810c1e0c02dc937a60efef9cffd",
  "acceptanceScenarios": [
    "Confirmed Restart and Quit refuse queued or running publications and leave the job and panel alone.",
    "An accepted shutdown refuses new publication jobs, including a request already preparing a project.",
    "The status bar explains why Restart is unavailable and restores it when the last active publication ends."
  ],
  "archiveDigest": "0344299a7cf52fa57fa6ce62ffb57e722e0a88bd70fde87d56725f2f81a0042f",
  "specDigest": "3c4475221dffd13f7b1414d3f5af117071b488ea2f8fd72f0c337cfeaae741ac",
  "tasksDigest": "7ea7ee8c874e9508ee16d677102a121edcbec7037f8ee9b75632bc1b4e694bac",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
