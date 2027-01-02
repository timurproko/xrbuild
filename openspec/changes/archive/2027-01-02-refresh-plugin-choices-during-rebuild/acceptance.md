# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Output reads Refreshing, disabled, while plugins rebuild and its saved display provider is missing from the list read meanwhile.
- Once the rebuild ends, Output shows the saved provider again, or its name with (not available) when it is still missing.
- Input keeps a saved Hands checked, disabled and reading Refreshing while facts read during a rebuild would hide it.
- Skeleton provider keeps its chosen provider, disabled and reading Refreshing, while a rebuild hides it.
- No other choice is chosen or saved while a choice waits for a rebuild.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "refresh-plugin-choices-during-rebuild",
  "sourcePr": 967,
  "archive": "openspec/changes/archive/2027-01-02-refresh-plugin-choices-during-rebuild/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-refresh-plugin-choices-during-rebuild/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "5674b64499d98c4200745fcec10f2b3a294b2407",
  "acceptanceScenarios": [
    "Output reads Refreshing, disabled, while plugins rebuild and its saved display provider is missing from the list read meanwhile.",
    "Once the rebuild ends, Output shows the saved provider again, or its name with (not available) when it is still missing.",
    "Input keeps a saved Hands checked, disabled and reading Refreshing while facts read during a rebuild would hide it.",
    "Skeleton provider keeps its chosen provider, disabled and reading Refreshing, while a rebuild hides it.",
    "No other choice is chosen or saved while a choice waits for a rebuild."
  ],
  "archiveDigest": "e5086914d789783d6b3c024929f31933efd91bc408c52ab11cf326c5af8a25ce",
  "specDigest": "d59fc523c64d176320eb36b8a6528d257f4eee719a4794091928b3595f1c3073",
  "tasksDigest": "90ce08e1128511e2987a85bac674dbf62ab0021ab0b0560f3a73492ae8a7ea90",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
