# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With the first connect reply held past two seconds after the managed gateway handled it, recorded hand frames reach that gateway and geometry returns.
- A connect answered with a refusal or an unusable negotiation still ends the attempts, and each attempt keeps its two-second limit.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "retry-unanswered-mesh-connect",
  "sourcePr": 470,
  "archive": "openspec/changes/archive/2026-12-24-retry-unanswered-mesh-connect/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-retry-unanswered-mesh-connect/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "5b9e1f02d9caf8c8e7ae0dc58692e222bbdaa149",
  "acceptanceScenarios": [
    "With the first connect reply held past two seconds after the managed gateway handled it, recorded hand frames reach that gateway and geometry returns.",
    "A connect answered with a refusal or an unusable negotiation still ends the attempts, and each attempt keeps its two-second limit."
  ],
  "archiveDigest": "b3e2edc2dc95d62b0726fc4168b4b1cac82103e0dfbe9f7aa89b37baeba06ec8",
  "specDigest": "123d18eed129564395d50c1cbec3fe8f0c19eea02fa8dc657167d084c26a14ad",
  "tasksDigest": "95cc169284ecf3b34ba77253d8690d8c6210046bff4eadefd51af43e84ec3146",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
