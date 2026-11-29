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
  "specBaseSha": "0634cf0ae967825ac0dfa0724dc29d9a9b47a381",
  "acceptanceScenarios": [
    "Standalone runtime entries provide the SDK, React bindings and UI controls without imports into core sources.",
    "Neutral manifests take precedence while legacy apps remain readable and explicit migration logs its source diff before writing.",
    "New apps and independent embedded copies include portable runtime and component dependencies without core path aliases.",
    "App-file branding is blocking, and real Launcher desktop packages preserve authored scripts with zero branding warnings."
  ],
  "archiveDigest": "c54b6fee0916dff6493b8b5ba9609e64ea791e277c80c9e801c7c9e533bee291",
  "specDigest": "102aa1b4d55bd03ade9bc19a09f7adb30d0e4141b719daec913d7c1eeb57e478",
  "tasksDigest": "dcdebae875b94dd6fc6120b556c0bb38b3a07ae3fcd01608328e924b7e6a7ea4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
