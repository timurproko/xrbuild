# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- In a 420 px window the Apps header shows the whole run status, the red recording counter included, after the brand.
- In a 390 px window Desktop Render's dropdowns and their arrows lie inside the window, and the page does not scroll sideways.
- Between 621 and 757 px Apps and Debug Tests stack their list above their content instead of scrolling sideways.
- In a 420 px window the Hands and Debug run controls no longer cover the brand or the controls beside them.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fit-narrow-apps-window",
  "sourcePr": 814,
  "archive": "openspec/changes/archive/2027-01-01-fit-narrow-apps-window/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-fit-narrow-apps-window/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "5a7c71adf645719ee5359e8e37561270269c7898",
  "acceptanceScenarios": [
    "In a 420 px window the Apps header shows the whole run status, the red recording counter included, after the brand.",
    "In a 390 px window Desktop Render's dropdowns and their arrows lie inside the window, and the page does not scroll sideways.",
    "Between 621 and 757 px Apps and Debug Tests stack their list above their content instead of scrolling sideways.",
    "In a 420 px window the Hands and Debug run controls no longer cover the brand or the controls beside them."
  ],
  "archiveDigest": "21106cfe76cbc6b5fee454addb82ee2df3649287f46dd60c5b5591180e5ddaa7",
  "specDigest": "2c9f42e5a046dfb6c8c1abc168a53b3f575a0a376773d723c856bc94441e5f64",
  "tasksDigest": "db56f96453d606e7b28219905fcb074155da67eba05dec274b6fba17e6136fdb",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
