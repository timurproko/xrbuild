# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The project row menu shows Duplicate for live, valid projects; it asks for the name like New project and refuses taken names.
- A duplicate appears in the source's section with its own folder, name, package name, and a unique or cleared package ID.
- A duplicate has no packaging history or publication route, and copies authored files but no dependencies, caches, secrets or build output.
- Linked sources refuse the duplicate and leave nothing behind; busy, running or archived sources are refused.
- After New project or Duplicate the project is selected with its detail pane and run header drawn at once, while its button shows progress.
- The Desktop and Browser Run switch reads Camera, with 2D on its left and 3D on its right, the active side emphasized.
- The shared switch offers side labels, documented in the design system with a gallery example.
- Camera stores the same flat value as before, and its run chip still reads 2D or 3D.
- No context menu opens over a running app, and right or middle clicks never press interaction targets.
- Apps hear named mouse button presses and releases through runtime.onMouseButton, including chorded buttons.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "app-development-fixes",
  "sourcePr": 216,
  "archive": "openspec/changes/archive/2026-12-14-app-development-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-14-app-development-fixes/acceptance.md",
  "finalizedDate": "2026-12-14",
  "specBaseSha": "d14bfc932878c98f9e997dceea8e15cadb749e20",
  "acceptanceScenarios": [
    "The project row menu shows Duplicate for live, valid projects; it asks for the name like New project and refuses taken names.",
    "A duplicate appears in the source's section with its own folder, name, package name, and a unique or cleared package ID.",
    "A duplicate has no packaging history or publication route, and copies authored files but no dependencies, caches, secrets or build output.",
    "Linked sources refuse the duplicate and leave nothing behind; busy, running or archived sources are refused.",
    "After New project or Duplicate the project is selected with its detail pane and run header drawn at once, while its button shows progress.",
    "The Desktop and Browser Run switch reads Camera, with 2D on its left and 3D on its right, the active side emphasized.",
    "The shared switch offers side labels, documented in the design system with a gallery example.",
    "Camera stores the same flat value as before, and its run chip still reads 2D or 3D.",
    "No context menu opens over a running app, and right or middle clicks never press interaction targets.",
    "Apps hear named mouse button presses and releases through runtime.onMouseButton, including chorded buttons."
  ],
  "archiveDigest": "2ed2c4cd549860d3046287b2541706c18d7a92c14c7c7de0df13fb9d41633e1f",
  "specDigest": "4e4587b139b5910d185d1be4a6da59a01b3e14d46d9afde81f5d669e26b05a4a",
  "tasksDigest": "f4daf9fa6599cdc6ac7ded0ab9670b1f76ffb3e25efcc082fd02911ee47349d0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
