# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Display waits for the selected settings, screens and provider inventory.
- Reordered Application headings match their sections and settings tab cursors match the interaction.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "panel-display-settings-polish",
  "sourcePr": 339,
  "archive": "openspec/changes/archive/2026-12-21-panel-display-settings-polish/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-21-panel-display-settings-polish/acceptance.md",
  "finalizedDate": "2026-12-21",
  "specBaseSha": "07fec5c8f0931af55f1fc74534bed3b983b845e3",
  "acceptanceScenarios": [
    "Display waits for the selected settings, screens and provider inventory.",
    "Reordered Application headings match their sections and settings tab cursors match the interaction."
  ],
  "archiveDigest": "53e0756b8a09bcc7ba9dec7a874b3290d10aabfc8182273775e735fabac43d23",
  "specDigest": "bbb1b2c65520b3f8ff3f76b81e8240efaf4d2aa4e895c6961897f5be3e0ec6dc",
  "tasksDigest": "cfdb94d4e5175e35ec035d6b1b21279f9cf11a2edf2b8c6fe41eb01b5e42d1eb",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
