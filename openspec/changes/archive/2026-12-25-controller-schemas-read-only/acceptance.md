# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Reading the controller mapping store never creates or rewrites its file.
- The panel serves one GET route for controller schemas and does not serve the removed write routes.
- A missing or invalid controller store leaves the shipped presets listed and the file untouched.
- A WebXR preview shows the store's bindings as they are at each load.
- An app whose named schema is missing builds with Default and a warning.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "controller-schemas-read-only",
  "sourcePr": 522,
  "archive": "openspec/changes/archive/2026-12-25-controller-schemas-read-only/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-controller-schemas-read-only/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "9c3237b7d5baaacba714eb4c5cfb92554dbea278",
  "acceptanceScenarios": [
    "Reading the controller mapping store never creates or rewrites its file.",
    "The panel serves one GET route for controller schemas and does not serve the removed write routes.",
    "A missing or invalid controller store leaves the shipped presets listed and the file untouched.",
    "A WebXR preview shows the store's bindings as they are at each load.",
    "An app whose named schema is missing builds with Default and a warning."
  ],
  "archiveDigest": "39b270ac57c9b21f3dfb99971b0e6a00c29d3ab92110e1534ad3096ac220828c",
  "specDigest": "6c36bb7a66e995a64403b308e7cf723b09fa289404f02f6c98e4a2537a735eba",
  "tasksDigest": "6f9de020f6805900cf815fba9f75691fa8bf04b6f4fe98d6898a640bb89ecf83",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
