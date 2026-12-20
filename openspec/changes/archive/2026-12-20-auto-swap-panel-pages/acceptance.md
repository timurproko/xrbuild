# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Changed browser scripts swap an idle page while retaining typed text and the existing server instance.
- An open dialog delays the swap, and a changed server source still marks Restart as needed.
- Stylesheets retain their in-place replacement and the panel freshness endpoint remains unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "auto-swap-panel-pages",
  "sourcePr": 268,
  "archive": "openspec/changes/archive/2026-12-20-auto-swap-panel-pages/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-auto-swap-panel-pages/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "791325b659aafd34c728be560f2851adca2fa026",
  "acceptanceScenarios": [
    "Changed browser scripts swap an idle page while retaining typed text and the existing server instance.",
    "An open dialog delays the swap, and a changed server source still marks Restart as needed.",
    "Stylesheets retain their in-place replacement and the panel freshness endpoint remains unchanged."
  ],
  "archiveDigest": "4934fdef4c7d09ca2f339330e4a3d39587dd447cbf26854bea2ccf91c206e562",
  "specDigest": "a3cd420e3a8c17e78b36e24637b8932f5d9af409b4f711d54bd2b0edbc3c72e0",
  "tasksDigest": "46a2cc3a06863d84fd8784f739a25d6d25d5313bc799f538beef63dc4b7c6308",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
