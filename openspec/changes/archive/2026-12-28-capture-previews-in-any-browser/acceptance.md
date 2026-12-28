# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With a Firefox preview running, pressing the camera saves a Browser capture of the app page.
- A Firefox preview stays running after Start, and Stop closes its window.
- A Firefox preview that cannot be captured shows a message saying why and asking to start the preview again.
- While an app runs, the camera stays in the Apps run bar and is enabled.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-firefox-screenshots",
  "sourcePr": 592,
  "archive": "openspec/changes/archive/2026-12-28-add-firefox-screenshots/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-28-add-firefox-screenshots/acceptance.md",
  "finalizedDate": "2026-12-28",
  "specBaseSha": "30615313a31d707714462cc8851eb819061278c1",
  "acceptanceScenarios": [
    "With a Firefox preview running, pressing the camera saves a Browser capture of the app page.",
    "A Firefox preview stays running after Start, and Stop closes its window.",
    "A Firefox preview that cannot be captured shows a message saying why and asking to start the preview again.",
    "While an app runs, the camera stays in the Apps run bar and is enabled."
  ],
  "archiveDigest": "cdb044777256ff3fb876dd653dded5dafce807ca946f4a47f2cefdcc32f8fd3a",
  "specDigest": "214eb1cceebf38eb8ad9af7ee321775d490cde4d6cf1d529efe4f7a7033d46e0",
  "tasksDigest": "598d67d2981ee691e01a45606e9137b1c4e5a82ce76570c1bf5607d377a832bd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
