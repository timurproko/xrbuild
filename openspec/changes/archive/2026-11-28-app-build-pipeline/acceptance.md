# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Package targets receive a verified neutral tree containing only the built app, host runtime and selected provider payloads.
- Version 2 plugin payloads resolve pinned runtime libraries, models and configuration; older inventories warn during migration.
- Missing imports, changed/undeclared files, author paths and non-app build-tool markers stop delivery; app-only branding emits visible migration warnings.
- Desktop formats verified inventories, preserves existing package versions and includes a hand provider dependency fixture.
- Target filesystem boundaries reject external reads and input writes while keeping unrelated panel jobs isolated.
- Current SDK apps including Launcher package with visible app-branding warnings; neutral-app-runtime (PR #79) must restore blocking app-branding checks.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "app-build-pipeline",
  "sourcePr": 78,
  "archive": "openspec/changes/archive/2026-11-28-app-build-pipeline/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-28-app-build-pipeline/acceptance.md",
  "finalizedDate": "2026-11-28",
  "specBaseSha": "8f04820b931f3b75e217f3a18901c0eba5d1b8ad",
  "acceptanceScenarios": [
    "Package targets receive a verified neutral tree containing only the built app, host runtime and selected provider payloads.",
    "Version 2 plugin payloads resolve pinned runtime libraries, models and configuration; older inventories warn during migration.",
    "Missing imports, changed/undeclared files, author paths and non-app build-tool markers stop delivery; app-only branding emits visible migration warnings.",
    "Desktop formats verified inventories, preserves existing package versions and includes a hand provider dependency fixture.",
    "Target filesystem boundaries reject external reads and input writes while keeping unrelated panel jobs isolated.",
    "Current SDK apps including Launcher package with visible app-branding warnings; neutral-app-runtime (PR #79) must restore blocking app-branding checks."
  ],
  "archiveDigest": "50a84d8a88edc45033dec2da595849bfdba162ee3e1dd90ae423fb475f637872",
  "specDigest": "28a1ee3fa19f96eabae34021625840e364394fb13b871c24867f3c5e59f793b6",
  "tasksDigest": "6e480e9e798db49e1cec8006f3519767f281fed63eda3fc23f7cdbef4765b1e7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
