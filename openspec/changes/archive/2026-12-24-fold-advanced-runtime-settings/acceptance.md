# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A runtime setting marked advanced loads, and its settings card shows it only inside a closed Advanced section after all other sections.
- An advanced runtime setting draws no section heading of its own, whatever section it names.
- Opened, the Advanced section spans the settings card and lays its fields in the card's two columns.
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
  "specBaseSha": "848c2ebea2b78f67a7e5af6b3e3b059414d350e6",
  "acceptanceScenarios": [
    "A runtime setting marked advanced loads, and its settings card shows it only inside a closed Advanced section after all other sections.",
    "An advanced runtime setting draws no section heading of its own, whatever section it names.",
    "Opened, the Advanced section spans the settings card and lays its fields in the card's two columns.",
    "Changing a folded field saves it at once, storing only the chosen value as other runtime settings do."
  ],
  "archiveDigest": "183631d2334b02a5fe9335b0167e2530baee8a2c114ed1d9ce9dfbb3cd37cb6d",
  "specDigest": "7ceb0d418f5874af61aacf8e50139f5b0886e00e8d14f4949ad2d745ef7064e4",
  "tasksDigest": "039163ec3cb5445b2ce2f718f0249fab01f58fcae115dfcceaf34c4575ee445f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
