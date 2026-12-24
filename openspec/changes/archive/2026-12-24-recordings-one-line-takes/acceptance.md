# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Each saved take shows its name, range and kinds on one line joined by dots, and a long name ends in an ellipsis.
- Hovering or focusing a take shows its Rename and Delete buttons on the right while the row keeps its background and text.
- A take's Delete confirms with its name and removes only that take; the toolbar has no Delete button.
- Rename opens the shared name editor on the take's own line and the row keeps its height.
- Play, Stop, the In/Out slider and the time sit in the drawer header, which stays as tall as the Logs header.
- A console tab's header mount spans the width between its title and its toolbar actions while it has content.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "recordings-one-line-takes",
  "sourcePr": 509,
  "archive": "openspec/changes/archive/2026-12-24-recordings-one-line-takes/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-recordings-one-line-takes/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "139d094e63fda7e7a53b3a92b3c5de4019d1b339",
  "acceptanceScenarios": [
    "Each saved take shows its name, range and kinds on one line joined by dots, and a long name ends in an ellipsis.",
    "Hovering or focusing a take shows its Rename and Delete buttons on the right while the row keeps its background and text.",
    "A take's Delete confirms with its name and removes only that take; the toolbar has no Delete button.",
    "Rename opens the shared name editor on the take's own line and the row keeps its height.",
    "Play, Stop, the In/Out slider and the time sit in the drawer header, which stays as tall as the Logs header.",
    "A console tab's header mount spans the width between its title and its toolbar actions while it has content."
  ],
  "archiveDigest": "68c9d9221a384291a6fb8ebd7deb59090528a910c4a936f24751a7d62b59ba94",
  "specDigest": "af6a9473193ef40a9c64f3b4649db6d26f78ec3622980f613c51b0cdaa132936",
  "tasksDigest": "44755f2ad9c56409f5b2567ac6bd2d02830e0d3e8bfa59cf3063f78aeddb788f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
