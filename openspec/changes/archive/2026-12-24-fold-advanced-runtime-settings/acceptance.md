# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A runtime setting marked advanced loads, and its settings card shows it only inside a closed Advanced disclosure at the end of its own section, with no divider line above it.
- An advanced runtime setting draws no section heading of its own.
- Opened, the Advanced disclosure spans the settings card and lays its fields in the card's two columns.
- Changing a folded field saves it at once, storing only the chosen value as other runtime settings do.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fold-advanced-runtime-settings",
  "sourcePr": 456,
  "archive": "openspec/changes/archive/2026-12-24-fold-advanced-runtime-settings/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-fold-advanced-runtime-settings/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "aa650078f5a82be62d65217e693542c859ac6178",
  "acceptanceScenarios": [
    "A runtime setting marked advanced loads, and its settings card shows it only inside a closed Advanced disclosure at the end of its own section, with no divider line above it.",
    "An advanced runtime setting draws no section heading of its own.",
    "Opened, the Advanced disclosure spans the settings card and lays its fields in the card's two columns.",
    "Changing a folded field saves it at once, storing only the chosen value as other runtime settings do."
  ],
  "archiveDigest": "7990c4b724e418feb5b42f33cce07902dede6c738c3235b34364754a522500e9",
  "specDigest": "e591a974c64d39d0f1a579ea7e879291ee573b69e8ab20e7a86a058f578c1798",
  "tasksDigest": "1467f326a7e65139c4a2e5546f006169bd4854fd0574d59a0312a4bb275a6d85",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
