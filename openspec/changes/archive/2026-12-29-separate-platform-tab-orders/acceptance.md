# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Run and Build each keep their own platform tab order after switching surfaces or reloading.
- A surface with no new order still displays the old shared order without rewriting the workspace on read.
- Dropping a tab does not select it, and a failed save does not undo a successful reorder on the other surface.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "separate-platform-tab-orders",
  "sourcePr": 632,
  "archive": "openspec/changes/archive/2026-12-29-separate-platform-tab-orders/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-separate-platform-tab-orders/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "db093fa13ef5da04d5eec4dbe7f7420144cdcd93",
  "acceptanceScenarios": [
    "Run and Build each keep their own platform tab order after switching surfaces or reloading.",
    "A surface with no new order still displays the old shared order without rewriting the workspace on read.",
    "Dropping a tab does not select it, and a failed save does not undo a successful reorder on the other surface."
  ],
  "archiveDigest": "788bd3844bc823e8d4b8a08735a6dbccd2f557503968653a19efdcb2b014b843",
  "specDigest": "6fca21b71ff0edd276b11faf474abc41a3ea96c01789886d8c01d2d1c40d6e71",
  "tasksDigest": "2297fc2d93504ad8b6c5114a7025a4c32dd0716c7fe01dad030ab6046d9ce30d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
