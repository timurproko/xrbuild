# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Debug Tests' App and Installed Windows app dropdowns take one column of their card's field grid, not its full width.
- Desktop Render's Eye width takes one column, as wide as Quality and the other Render dropdowns above it.
- A field grid that shows one column still draws its dropdowns as wide as the grid.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-lone-dropdown-in-its-column",
  "sourcePr": 772,
  "archive": "openspec/changes/archive/2026-12-31-keep-lone-dropdown-in-its-column/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-keep-lone-dropdown-in-its-column/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "a7c66f0a41932fe505c9863015364ca40f8e7a99",
  "acceptanceScenarios": [
    "Debug Tests' App and Installed Windows app dropdowns take one column of their card's field grid, not its full width.",
    "Desktop Render's Eye width takes one column, as wide as Quality and the other Render dropdowns above it.",
    "A field grid that shows one column still draws its dropdowns as wide as the grid."
  ],
  "archiveDigest": "f6e8dab987bd7d0f1181ccd59f14d11d9e91074e10aba8bbf35df74b08a00eed",
  "specDigest": "7dc585e28f23878429ced4973b9dd8444870d09f6af5fe55f9c7ace9b5809dc8",
  "tasksDigest": "f330a8a6f3fc6decf58616867f8d0b3d4611431168ccb5c87fceef9c4fdac12f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
