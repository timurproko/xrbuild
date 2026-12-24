# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Debug guide's card table lists the page rate limit in the FPS row and no longer in the Session row.
- The debug-module spec says the FPS card's Page rate limit row shows a new limit and the Session card has no such row.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "show-page-rate-limit-on-fps-card",
  "sourcePr": 483,
  "archive": "openspec/changes/archive/2026-12-24-show-page-rate-limit-on-fps-card/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-show-page-rate-limit-on-fps-card/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "8d9efa80f117ff9db1bd47bc7dafbaaa9b40759e",
  "acceptanceScenarios": [
    "The Debug guide's card table lists the page rate limit in the FPS row and no longer in the Session row.",
    "The debug-module spec says the FPS card's Page rate limit row shows a new limit and the Session card has no such row."
  ],
  "archiveDigest": "84ab0ce4132dce7cf288f65900be35dd71d8e885f95ef32c780a3580c1a63a70",
  "specDigest": "e30167ee14aedd688eb5f0ebe9ca7299991ebb84f24daa49b75bfc54df57e98e",
  "tasksDigest": "b8a56772f3a31fd196499cb4738f073b2122a5192cc248507f9b4860866f045f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
