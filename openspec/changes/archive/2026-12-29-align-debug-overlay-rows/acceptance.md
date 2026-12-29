# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A lone card moves to the left edge, center, or right edge when horizontal Position changes.
- Full rows keep their card widths, board order, and vertical placement.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "align-debug-overlay-rows",
  "sourcePr": 636,
  "archive": "openspec/changes/archive/2026-12-29-align-debug-overlay-rows/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-align-debug-overlay-rows/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "4d9dd199054036f623ca9e3e7b97dba6984fca67",
  "acceptanceScenarios": [
    "A lone card moves to the left edge, center, or right edge when horizontal Position changes.",
    "Full rows keep their card widths, board order, and vertical placement."
  ],
  "archiveDigest": "76669138fecfe43b00a43eef708d1388feefe30b8b7884081d5617216204861a",
  "specDigest": "d33c94fe71a3e6313cee1744b53826a30b9ed7324a4a0fcb1d9142c09ed28744",
  "tasksDigest": "a0f69bf1fca0becb92c05d80e1a0bbc226e3ab9dbb2871f6363e27635761898e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
