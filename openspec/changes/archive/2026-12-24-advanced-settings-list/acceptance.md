# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A runtime setting named in a top-level advancedSettings list loads with its advanced flag set and folds into its section's closed Advanced.
- A setting listed in advancedSettings and one marked advanced fold into the same Advanced disclosure at the end of their section.
- A runtime setting marked advanced on its own still folds, with or without an advancedSettings list.
- A list naming a panel setting, a missing key or a repeated key, or a list that is not one of strings, refuses the manifest.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "advanced-settings-list",
  "sourcePr": 502,
  "archive": "openspec/changes/archive/2026-12-24-advanced-settings-list/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-advanced-settings-list/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "5c2893b41f128d8870c851cabef99536fa7a89b9",
  "acceptanceScenarios": [
    "A runtime setting named in a top-level advancedSettings list loads with its advanced flag set and folds into its section's closed Advanced.",
    "A setting listed in advancedSettings and one marked advanced fold into the same Advanced disclosure at the end of their section.",
    "A runtime setting marked advanced on its own still folds, with or without an advancedSettings list.",
    "A list naming a panel setting, a missing key or a repeated key, or a list that is not one of strings, refuses the manifest."
  ],
  "archiveDigest": "a3fc922701ba414af0450daa53a6cfd02e9ed6a75bb0a7afee27c19adc3f5006",
  "specDigest": "82f520ec8928da999e2b272dfafee3fcb95421103812dc29f293dc3067910340",
  "tasksDigest": "790e54e15a21c21695644ee656123bc99dfe51cbfa56fb06f9cda8bf92be5e46",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
