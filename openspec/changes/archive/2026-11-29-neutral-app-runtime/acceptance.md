# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Standalone runtime entries provide the SDK, React bindings and UI controls without imports into core sources.
- Neutral manifests take precedence while legacy apps remain readable and explicit migration logs its source diff before writing.
- New apps and independent embedded copies include portable runtime and component dependencies without core path aliases.
- App-file branding is blocking, and real Launcher desktop packages preserve authored scripts with zero branding warnings.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "neutral-app-runtime",
  "sourcePr": 79,
  "archive": "openspec/changes/archive/2026-11-29-neutral-app-runtime/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-29-neutral-app-runtime/acceptance.md",
  "finalizedDate": "2026-11-29",
  "specBaseSha": "668960aeef395e93356ee0642410cb4c53279668",
  "acceptanceScenarios": [
    "Standalone runtime entries provide the SDK, React bindings and UI controls without imports into core sources.",
    "Neutral manifests take precedence while legacy apps remain readable and explicit migration logs its source diff before writing.",
    "New apps and independent embedded copies include portable runtime and component dependencies without core path aliases.",
    "App-file branding is blocking, and real Launcher desktop packages preserve authored scripts with zero branding warnings."
  ],
  "archiveDigest": "2dac49ab4cc33a8ac0ccb7fd62e9c226dc46ccd10dfae4724e91c472f1534fa5",
  "specDigest": "d47326377faa019ea6281b650eb8a95b87352c0c44fc47eab8dee8553835db0a",
  "tasksDigest": "dcdebae875b94dd6fc6120b556c0bb38b3a07ae3fcd01608328e924b7e6a7ea4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
