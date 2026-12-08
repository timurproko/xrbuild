# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Pressing Run on the Build or Publish tab starts the run on the Run tab's platform and preset while that tab stays selected.
- A runner job that conflicts with an active one waits as Queued, starts by itself in order and can be cancelled.
- Each app saves its own scene cursor, Dot and Scale, which reach Run, preview, Build and Export and apply live to a running app.
- Menus, submenus and dropdown lists paint above the overlay scrollbars in a small window.
- The first packager tools check shows a busy Checking button with a tooltip and a hint; a re-check keeps Setup pressable.
- Host info carries appVersion from a package's build version or the Build platform's manifest version, and none otherwise.
- The mesh loading bar a package shows only rises: the host's runtime share first, then the processor's reports.
- Editing or deleting a preset from an app's Hands dialog changes only that app's own Custom values, never the workspace's.
- A Build pressed while a host Rebuild is queued or running waits for it and packages the host that Rebuild makes.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "control-panel-live-updates",
  "sourcePr": 151,
  "archive": "openspec/changes/archive/2026-12-08-control-panel-live-updates/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-08-control-panel-live-updates/acceptance.md",
  "finalizedDate": "2026-12-08",
  "specBaseSha": "a01321d0ccffee5434dcfad030d5eba2e5c0eb39",
  "acceptanceScenarios": [
    "Pressing Run on the Build or Publish tab starts the run on the Run tab's platform and preset while that tab stays selected.",
    "A runner job that conflicts with an active one waits as Queued, starts by itself in order and can be cancelled.",
    "Each app saves its own scene cursor, Dot and Scale, which reach Run, preview, Build and Export and apply live to a running app.",
    "Menus, submenus and dropdown lists paint above the overlay scrollbars in a small window.",
    "The first packager tools check shows a busy Checking button with a tooltip and a hint; a re-check keeps Setup pressable.",
    "Host info carries appVersion from a package's build version or the Build platform's manifest version, and none otherwise.",
    "The mesh loading bar a package shows only rises: the host's runtime share first, then the processor's reports.",
    "Editing or deleting a preset from an app's Hands dialog changes only that app's own Custom values, never the workspace's.",
    "A Build pressed while a host Rebuild is queued or running waits for it and packages the host that Rebuild makes."
  ],
  "archiveDigest": "fe47b0f702972153b102bfcaf0f2769ea9e77a870fecc45417d7c7e8405c72bb",
  "specDigest": "e0098ae276cf61b93699b2da2cff94a6a8dcaab42284de18007e10a9f5d2f6ea",
  "tasksDigest": "7cca7fb3ac329d142f32adda7557be3295ccfdc4f23a3a29349f708c7c844650",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
