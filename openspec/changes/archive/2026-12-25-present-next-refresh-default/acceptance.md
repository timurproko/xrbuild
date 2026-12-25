# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A host started with a hand input shown on a display, Sync off and no present option presents at the next display refresh.
- A host started with --present-next-refresh=off keeps the blocking Present and its start line names the option off.
- Runs with Sync on at launch, no hand input, the hidden diagnostic renderer or an icon render keep the path they had before.
- The present check's option-off run reaches the host as --present-next-refresh=off, so it still measures the blocking Present.
- The reviewed prerequisite producer pin matches the changed host sources, with a review note.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "present-next-refresh-default",
  "sourcePr": 535,
  "archive": "openspec/changes/archive/2026-12-25-present-next-refresh-default/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-present-next-refresh-default/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "e71643172107ae741b3777bb29d840ef9adf84ce",
  "acceptanceScenarios": [
    "A host started with a hand input shown on a display, Sync off and no present option presents at the next display refresh.",
    "A host started with --present-next-refresh=off keeps the blocking Present and its start line names the option off.",
    "Runs with Sync on at launch, no hand input, the hidden diagnostic renderer or an icon render keep the path they had before.",
    "The present check's option-off run reaches the host as --present-next-refresh=off, so it still measures the blocking Present.",
    "The reviewed prerequisite producer pin matches the changed host sources, with a review note."
  ],
  "archiveDigest": "d4ccd2d81685ab62ccf4ed7ad76743507727ec8c3f313927d6fa6384966c838a",
  "specDigest": "2b16208315fc4bd696da2e9b49b3ca255914836e076e5ed57022aea1172d0389",
  "tasksDigest": "684793309d72cdc59c9dd9839307272721b5210900622e805fec6163c1ecb3e9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
