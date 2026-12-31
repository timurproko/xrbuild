# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A host that exits at once fails Play within a second with the host's own reason.
- A host that never prints a status line is closed at the limit and reported as such.
- Another running host (exit code 3) is named with its Stop button whenever it exits, and Stop ends it by force after 20 s.
- A main page that cannot load ends the launch with that reason instead of a black window.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "desktop-launch-fails-fast",
  "sourcePr": 770,
  "archive": "openspec/changes/archive/2026-12-31-desktop-launch-fails-fast/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-desktop-launch-fails-fast/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "a7c66f0a41932fe505c9863015364ca40f8e7a99",
  "acceptanceScenarios": [
    "A host that exits at once fails Play within a second with the host's own reason.",
    "A host that never prints a status line is closed at the limit and reported as such.",
    "Another running host (exit code 3) is named with its Stop button whenever it exits, and Stop ends it by force after 20 s.",
    "A main page that cannot load ends the launch with that reason instead of a black window."
  ],
  "archiveDigest": "b474cde252627e5f7712a01cc99f7648af801b6f3c2179a38a1b788e7bd156cd",
  "specDigest": "61f9859443c5fe46e3b5585a5aef52668fb9e5097ca3b8d1af483937fe0d43ad",
  "tasksDigest": "70a446ad600814199dd20c81aeb89e8455b003d91436a0886a80a00158876f99",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
