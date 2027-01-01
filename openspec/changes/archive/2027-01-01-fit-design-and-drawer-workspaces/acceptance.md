# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Design at 390 px shows its component list above the page and does not scroll sideways.
- Design matches Apps at 390 px on layout padding, edges, sidebar width, sidebar heading, scrollbar track and gutter.
- At 420 px with the console drawer open, Apps, Settings, Plugins, Debug Tests and Design keep the sidebar above the content.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fit-design-and-drawer-workspaces",
  "sourcePr": 840,
  "archive": "openspec/changes/archive/2027-01-01-fit-design-and-drawer-workspaces/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-fit-design-and-drawer-workspaces/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "5a64e57ebf0cddb1d27ac5a37c4360a60b3f53cf",
  "acceptanceScenarios": [
    "Design at 390 px shows its component list above the page and does not scroll sideways.",
    "Design matches Apps at 390 px on layout padding, edges, sidebar width, sidebar heading, scrollbar track and gutter.",
    "At 420 px with the console drawer open, Apps, Settings, Plugins, Debug Tests and Design keep the sidebar above the content."
  ],
  "archiveDigest": "b2268c533886a4c424fee1d032d88abe3d9d9abb606ac678f5d082c4c60c0f5d",
  "specDigest": "4239aa8781b636b0548dd358e9063b390a0621c3a83be926f89c4164e5270280",
  "tasksDigest": "40b1d579fb2af01a23226bdfcefe48b929096cff7e2e081b85d601f9e3c4f753",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
