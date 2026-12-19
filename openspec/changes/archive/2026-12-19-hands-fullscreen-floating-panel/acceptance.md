# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The panel is hidden on entry to fullscreen, and the sidebar button shows and hides it.
- When shown, the panel floats at the right edge and does not span the full height.
- The 3D view stays full screen beneath the panel.
- The regular Hands layout is unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hands-fullscreen-floating-panel",
  "sourcePr": 262,
  "archive": "openspec/changes/archive/2026-12-19-hands-fullscreen-floating-panel/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-hands-fullscreen-floating-panel/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "05ce323c9aeeb64cf81b1592dd2970372fb5f092",
  "acceptanceScenarios": [
    "The panel is hidden on entry to fullscreen, and the sidebar button shows and hides it.",
    "When shown, the panel floats at the right edge and does not span the full height.",
    "The 3D view stays full screen beneath the panel.",
    "The regular Hands layout is unchanged."
  ],
  "archiveDigest": "36c0e8084a9ebbf7c3b102bf62e46a219f75c119c4cdb1d1a46274017253068e",
  "specDigest": "a09d0000b8fb0f3ecba3a50b902f4f04bb52914a9be9508d49749a156530f172",
  "tasksDigest": "aedb0aec33839abefaab7a730802053876bcaa1a8c6b2de20dd97b163619cd84",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
