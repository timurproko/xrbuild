# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The primitives draw the markup, classes and data attributes the panel already used, so the existing panel browser suites pass
- The Design gallery shows every primitive variant, size and state and draws its sidebar lists and publisher row from the panel components
- The boundary test fails on a store, feature or controller import in the primitives folder and passes without one
- The panel's Runtime and Apps views, run dock, console drawer and plugins page capture identically before and after

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "design-system-primitives",
  "sourcePr": 421,
  "archive": "openspec/changes/archive/2026-12-23-design-system-primitives/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-design-system-primitives/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "5c1e9b69aacb1aa8a2cae3f83aa31c67451c462a",
  "acceptanceScenarios": [
    "The primitives draw the markup, classes and data attributes the panel already used, so the existing panel browser suites pass",
    "The Design gallery shows every primitive variant, size and state and draws its sidebar lists and publisher row from the panel components",
    "The boundary test fails on a store, feature or controller import in the primitives folder and passes without one",
    "The panel's Runtime and Apps views, run dock, console drawer and plugins page capture identically before and after"
  ],
  "archiveDigest": "69fb808617b342b4173002a66e87bc2fa5970975f405d4e1eaf4b5d3f4edb6c4",
  "specDigest": "0459e5cc0f4106a1dc8deffe7f095a8053c7ff14dcb34a9307963c9f1658090c",
  "tasksDigest": "76431284c00d91aae9632f95a1493e5c3a3fa8bbfa2a6fa5d69be4c651115b37",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
