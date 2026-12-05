# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The development Preparing page shows one sentence per stage; warnings stay in the terminal.
- Build opens its dialog on the first press, after a typed title or during a packager check.
- Build prepares a needed runtime through the owning plugin's delivery-runtime-setup export.
- A Desktop package holds the app-named host and app.json, in an archive named title-version.zip.
- A Station archive is named after the title alone, and its list row shows the version after the name.
- A version typed by hand is saved for its platform and never snaps back to the stored one.
- The status bar keeps Rebuild while Build is locked, and Rebuild restarts the panel by itself when needed.
- Job logs show every line and offer an arrow back to the latest output when scrolled up.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "maintenance-cumulative-fixes-2",
  "sourcePr": 129,
  "archive": "openspec/changes/archive/2026-12-05-maintenance-cumulative-fixes-2/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-05-maintenance-cumulative-fixes-2/acceptance.md",
  "finalizedDate": "2026-12-05",
  "specBaseSha": "063d5df13cd73d363c9a5f8e76b5bca4296377c0",
  "acceptanceScenarios": [
    "The development Preparing page shows one sentence per stage; warnings stay in the terminal.",
    "Build opens its dialog on the first press, after a typed title or during a packager check.",
    "Build prepares a needed runtime through the owning plugin's delivery-runtime-setup export.",
    "A Desktop package holds the app-named host and app.json, in an archive named title-version.zip.",
    "A Station archive is named after the title alone, and its list row shows the version after the name.",
    "A version typed by hand is saved for its platform and never snaps back to the stored one.",
    "The status bar keeps Rebuild while Build is locked, and Rebuild restarts the panel by itself when needed.",
    "Job logs show every line and offer an arrow back to the latest output when scrolled up."
  ],
  "archiveDigest": "254806428f29d9630a80fc862c31b10c9562ea26f08f1290e1cc02be7338eefc",
  "specDigest": "154fe9b7ac20e0b6d15f5eacb7c576706e9224c425c993f67848b18f8b2afb0c",
  "tasksDigest": "883aa5a904944852d60cb5967dc738e33a27c4d76e965c658a1e0c0fc435a6bc",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
