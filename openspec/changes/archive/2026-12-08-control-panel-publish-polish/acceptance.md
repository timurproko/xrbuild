# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A publish, update or retry always ends in its job dialog with the live address or the reason and Retry.
- Localhost publishes over loopback http with no certificate and serves the live version again after a panel restart.
- Activate and Delete act on the release list as it is now, and a refused one says why in a toast.
- Busy action buttons keep their label and place, disabled, with one spinner after the row.
- The default app icon has no square behind it in the Apps list, the browser tab or a package.
- A published app's card reads Live in the shared chip style, centred in the card in every state.
- Settings shows no Hands tab where the platform cannot run the preset's hands, and a disabled switch keeps the default cursor.
- The status bar shows Rebuild, not Restart, while a rebuild is needed, and Restart only once it is done and still needed.
- A Build tab locked until rebuild keeps its platform choice and shows the Settings sections it shows unlocked.
- Publish lists live publishers in Builds-style rows that unpublish; its action row is Publish or Activate, Open… and Delete a version's menu.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "control-panel-publish-polish",
  "sourcePr": 153,
  "archive": "openspec/changes/archive/2026-12-08-control-panel-publish-polish/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-08-control-panel-publish-polish/acceptance.md",
  "finalizedDate": "2026-12-08",
  "specBaseSha": "b687aed887fc4679d9b8dc2b103858760c43826c",
  "acceptanceScenarios": [
    "A publish, update or retry always ends in its job dialog with the live address or the reason and Retry.",
    "Localhost publishes over loopback http with no certificate and serves the live version again after a panel restart.",
    "Activate and Delete act on the release list as it is now, and a refused one says why in a toast.",
    "Busy action buttons keep their label and place, disabled, with one spinner after the row.",
    "The default app icon has no square behind it in the Apps list, the browser tab or a package.",
    "A published app's card reads Live in the shared chip style, centred in the card in every state.",
    "Settings shows no Hands tab where the platform cannot run the preset's hands, and a disabled switch keeps the default cursor.",
    "The status bar shows Rebuild, not Restart, while a rebuild is needed, and Restart only once it is done and still needed.",
    "A Build tab locked until rebuild keeps its platform choice and shows the Settings sections it shows unlocked.",
    "Publish lists live publishers in Builds-style rows that unpublish; its action row is Publish or Activate, Open… and Delete a version's menu."
  ],
  "archiveDigest": "3af2bedeca14c0614f3977f37db0a027156ecd55ac469436fd7b3e7555c75cf1",
  "specDigest": "3c7636da581cbdcbb7c18039d3c56d6669cb775684e10a3736f9e8e1442d1a11",
  "tasksDigest": "89475f479782436a79675cd42125b61f8ed00cf38ade832dc141796d32641fd4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
