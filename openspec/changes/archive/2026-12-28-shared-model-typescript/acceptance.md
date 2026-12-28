# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The shared model is type-checked TypeScript that the panel server and the UI both import.
- A model file that reads the page, storage, the network or a node API fails the test that names it.
- New UI code is TypeScript: the list of JavaScript under the UI folder may only shrink.
- Nothing a person sees changes.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "shared-model-typescript",
  "sourcePr": 602,
  "archive": "openspec/changes/archive/2026-12-28-shared-model-typescript/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-28-shared-model-typescript/acceptance.md",
  "finalizedDate": "2026-12-28",
  "specBaseSha": "27bf7e6a7aa8056bb33c887b2736da26429bd8c0",
  "acceptanceScenarios": [
    "The shared model is type-checked TypeScript that the panel server and the UI both import.",
    "A model file that reads the page, storage, the network or a node API fails the test that names it.",
    "New UI code is TypeScript: the list of JavaScript under the UI folder may only shrink.",
    "Nothing a person sees changes."
  ],
  "archiveDigest": "f03ee226b02c3644211fecf7e8f76c5acc1105ebb9c55a00790385c057937fbb",
  "specDigest": "82814d1e4acee6d41cbc23d714f2e0de2edbf7d9497098e3bf2b8e423250c777",
  "tasksDigest": "33df332a69435b29779c19f1ea19035e1a3c3f90326886bae78c17002a5a2312",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
