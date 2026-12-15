# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Duplicating a live app creates a new project in its section with a fresh identity, progress feedback and no build output.
- Run starts with exactly the switch values shown, and Perspective, Render and cursor changes during a run are temporary for that run.
- Live run controls change at once, never flick back, keep the newest edit and are refused once their run has ended.
- Desktop windows open with their app icon, and the close X, mouse buttons and scene cursor behave in every run type.
- Each app's anti-aliasing and render scale apply per eye in browser, desktop and 3D display runs, editable during a run.
- Rebuild refreshes unedited runtime, library and UI Kit copies, backs up edited ones and rebuilds every out-of-date app.
- Dev server picks up shared runtime, UI Kit and component library edits without Rebuild or changing saved copies.
- Project sections show when empty, keep dropped projects in order, refuse invalid moves with a notice and rename in place.
- The UI Kit glass card, frost options and kit font redraw work, and apps load assets from their own assets folder.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "app-development-fixes",
  "sourcePr": 216,
  "archive": "openspec/changes/archive/2026-12-15-app-development-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-15-app-development-fixes/acceptance.md",
  "finalizedDate": "2026-12-15",
  "specBaseSha": "d14bfc932878c98f9e997dceea8e15cadb749e20",
  "acceptanceScenarios": [
    "Duplicating a live app creates a new project in its section with a fresh identity, progress feedback and no build output.",
    "Run starts with exactly the switch values shown, and Perspective, Render and cursor changes during a run are temporary for that run.",
    "Live run controls change at once, never flick back, keep the newest edit and are refused once their run has ended.",
    "Desktop windows open with their app icon, and the close X, mouse buttons and scene cursor behave in every run type.",
    "Each app's anti-aliasing and render scale apply per eye in browser, desktop and 3D display runs, editable during a run.",
    "Rebuild refreshes unedited runtime, library and UI Kit copies, backs up edited ones and rebuilds every out-of-date app.",
    "Dev server picks up shared runtime, UI Kit and component library edits without Rebuild or changing saved copies.",
    "Project sections show when empty, keep dropped projects in order, refuse invalid moves with a notice and rename in place.",
    "The UI Kit glass card, frost options and kit font redraw work, and apps load assets from their own assets folder."
  ],
  "archiveDigest": "589520f11b2049d2930ebb09ba388d68d73fb1ec6fd4398bbcb3646a35a71895",
  "specDigest": "73528118705a0e48065f4935f1bd687151e6b401ecd62692c79f6011fd658792",
  "tasksDigest": "67945d0b757943288aa7561c9c68c1d4151669a2986a0f23c7741355487f9158",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
