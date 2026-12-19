# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A text field focused while the panel loads keeps its focus and caret through the startup plugin read redraw, so the next keys land where the caret was.
- A number field focused before a redraw keeps its focus with its value selected, so a typed digit replaces the value.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-settings-focus-through-redraws",
  "sourcePr": 256,
  "archive": "openspec/changes/archive/2026-12-19-keep-settings-focus-through-redraws/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-keep-settings-focus-through-redraws/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "d81394f29996aa084bca800f06bb0768c5b9b41d",
  "acceptanceScenarios": [
    "A text field focused while the panel loads keeps its focus and caret through the startup plugin read redraw, so the next keys land where the caret was.",
    "A number field focused before a redraw keeps its focus with its value selected, so a typed digit replaces the value."
  ],
  "archiveDigest": "43c9981702aea58b4a47783b169d6c2cf7df2f52c93763f49239f4276f8484f2",
  "specDigest": "60b0e57798aa72759ea43942f150fe60af3946e08d2b6606c08f3739ebc6ad1f",
  "tasksDigest": "fa64b1788dc75198e5917b7cbe4cc221dff9bc83c4d467afb981ce3809b55075",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
