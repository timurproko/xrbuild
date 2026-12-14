# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The project row menu shows Duplicate for live, valid projects; it asks for the name like New project and refuses taken names.
- A duplicate appears in the source's section with its own folder, name, package name, and a unique or cleared package ID.
- A duplicate has no packaging history or publication route, and copies authored files but no dependencies, caches, secrets or build output.
- Linked sources refuse the duplicate and leave nothing behind; busy, running or archived sources are refused.
- After New project or Duplicate the project is selected with its detail pane and run header drawn at once, while its button shows progress.
- The Desktop and Browser Run switch reads Camera, with 2D on its left and 3D on its right, the active side emphasized; it stores the same flat value and chips still read 2D or 3D.
- The shared switch offers side labels, documented in the design system with a gallery example.
- No context menu opens over a running app, and right or middle clicks never press interaction targets.
- Apps hear named mouse button presses and releases through runtime.onMouseButton, including chorded buttons.
- Switch side labels are smaller, regular-weight muted text, and a sided or mirrored switch looks exactly like the standard switch.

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
    "The Desktop and Browser Run switch reads Camera, with 2D on its left and 3D on its right, the active side emphasized; it stores the same flat value and chips still read 2D or 3D.",
    "The shared switch offers side labels, documented in the design system with a gallery example.",
    "No context menu opens over a running app, and right or middle clicks never press interaction targets.",
    "Apps hear named mouse button presses and releases through runtime.onMouseButton, including chorded buttons.",
    "Switch side labels are smaller, regular-weight muted text, and a sided or mirrored switch looks exactly like the standard switch."
  ],
  "archiveDigest": "38e428be948efcbd88c22eaa6d7a3d2a94ed52c18655b6140f0b6f48f0c6765c",
  "specDigest": "8f2c8731d8d67d40da810fa1255ddc006aba39add5572965fefb21e4c468fa54",
  "tasksDigest": "e8bcd512db788f281eb7aca89c4af9c1b671374064c9563e0804b71cd27f9121",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
