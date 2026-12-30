# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The frozen core discovers the generic plugin without the opt-in field and resolves only its default runtime payload.
- Current core shows the opt-in under its controller and restores the saved value after hiding it.
- Preparation and staging select one checked payload, preserving the original graph and refusing ambiguous choices.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "legacy-compatible-runtime-variants",
  "sourcePr": 651,
  "archive": "openspec/changes/archive/2026-12-29-legacy-compatible-runtime-variants/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-legacy-compatible-runtime-variants/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "c88ffa0fdc0a18953cae6f75941aaa41780ef143",
  "acceptanceScenarios": [
    "The frozen core discovers the generic plugin without the opt-in field and resolves only its default runtime payload.",
    "Current core shows the opt-in under its controller and restores the saved value after hiding it.",
    "Preparation and staging select one checked payload, preserving the original graph and refusing ambiguous choices."
  ],
  "archiveDigest": "f506e9b2b426938e255fb9e42f8a6fbd843971440046a783f55451e0e7d2e7da",
  "specDigest": "19e1526e87f115fa6aab7ecd4bbbe02bbc4055ae7e390fd68f571b4fff43d952",
  "tasksDigest": "b8dd19a96145515bbb3567050addb613b48470f2cfdd7674e9f01de6616b6d3f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
