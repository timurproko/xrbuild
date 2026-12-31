# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- During an Update restart the Build tab keeps its tabs, platforms, package fields and Build in place
- A page reloaded by a restart shows extension tabs and run controls in place, disabled, until they mount
- A plugin the Update removed leaves the platforms, status bar and run control once the new panel has loaded

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-plugin-contributions-through-restart",
  "sourcePr": 786,
  "archive": "openspec/changes/archive/2026-12-31-keep-plugin-contributions-through-restart/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-keep-plugin-contributions-through-restart/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "c7fb787415a204f4c353fa3966317559f1decd05",
  "acceptanceScenarios": [
    "During an Update restart the Build tab keeps its tabs, platforms, package fields and Build in place",
    "A page reloaded by a restart shows extension tabs and run controls in place, disabled, until they mount",
    "A plugin the Update removed leaves the platforms, status bar and run control once the new panel has loaded"
  ],
  "archiveDigest": "8d698ab9454e3f03e72e288e5064c7b372102526b1b93596ed745660af8fd00f",
  "specDigest": "9081316c4028559097c3eeb017c6d7919e9e6065caaf07ff783b2e318b857514",
  "tasksDigest": "a0f5e510fc880c6dfb49cc9b5b7de017fe4a14de4a9add76c4fbff4f4428a4b5",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
