# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- With nothing changed, Rebuild ends after its checks in about 2 s and logs which steps it skipped.
- A changed plugin or app file rebuilds application components only; the host step is skipped (68.3 s became 24.8 s).
- Rebuild all ends the panel menu and recompiles components, host and plugins even when they are current.
- A host build whose output equals the published runtime keeps that runtime and skips portable verification.
- Component installs share one store per lock file, install offline once complete and recover from a damaged store online.
- Cache cleanup keeps the current lock file's package store and offers the others for removal.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "rebuild-skip-current",
  "sourcePr": 155,
  "archive": "openspec/changes/archive/2026-12-09-rebuild-skip-current/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-rebuild-skip-current/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "c3ec66cbd39a06538f2351ae4de2ff9cad82e2b4",
  "acceptanceScenarios": [
    "With nothing changed, Rebuild ends after its checks in about 2 s and logs which steps it skipped.",
    "A changed plugin or app file rebuilds application components only; the host step is skipped (68.3 s became 24.8 s).",
    "Rebuild all ends the panel menu and recompiles components, host and plugins even when they are current.",
    "A host build whose output equals the published runtime keeps that runtime and skips portable verification.",
    "Component installs share one store per lock file, install offline once complete and recover from a damaged store online.",
    "Cache cleanup keeps the current lock file's package store and offers the others for removal."
  ],
  "archiveDigest": "d90eac6b7d00bcf11dab4559187d86c70e27147e3d098f6dcd12ce1199873836",
  "specDigest": "dee04537b38a0f9fce945d97ccf79c9f8216e6057e9f348c6f8467bb388cbce1",
  "tasksDigest": "b74c38897a875fa31252e0b4a5a1167340fbdab711a826c95995ccbba150c8de",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
