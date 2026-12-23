# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Changing Bar position while an app shows its overlay moves its toolbar without a restart and keeps its cards.
- A toolbar choice the panel did not change stays.
- A new shortcut shows and hides the overlay in the running app, and the old one no longer does.
- A host that does not report its shortcut is sent nothing.
- The Debug tab's gear opens a dialog with Position, Bar position, Size, Opacity and Shortcut, and no widgets or presets.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "live-debug-overlay-options",
  "sourcePr": 426,
  "archive": "openspec/changes/archive/2026-12-23-live-debug-overlay-options/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-live-debug-overlay-options/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "a068f518510b15f5d6e70cfec9c7443638846885",
  "acceptanceScenarios": [
    "Changing Bar position while an app shows its overlay moves its toolbar without a restart and keeps its cards.",
    "A toolbar choice the panel did not change stays.",
    "A new shortcut shows and hides the overlay in the running app, and the old one no longer does.",
    "A host that does not report its shortcut is sent nothing.",
    "The Debug tab's gear opens a dialog with Position, Bar position, Size, Opacity and Shortcut, and no widgets or presets."
  ],
  "archiveDigest": "19528872fd627090d3d0b7e82e0791a0ae5f92e1108e870159b7c07cf3919e25",
  "specDigest": "40f6890bf8ba8a550310fba9ebc12583f7b9421b89368644ca0b3f2505260571",
  "tasksDigest": "a08144bb650e7b1734a5693eb895bac722aba69e840eadef40bd032aad14922f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
