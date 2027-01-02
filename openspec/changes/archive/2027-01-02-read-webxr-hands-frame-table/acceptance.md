# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A WebXR Hands take read back whole or in parts logs its frames and the share of valid joints in the hands it saw.
- A Hands readback that never answers leaves the take Incomplete; a refused take or an inconsistent frame table is Failed.
- Recorder photo and Hands and WebXR Hands recording read takes through one shared reader in recording-reads.mjs.
- The Run launch preview output type no longer depends on the order the compiler meets its source files.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "read-webxr-hands-frame-table",
  "sourcePr": 953,
  "archive": "openspec/changes/archive/2027-01-02-read-webxr-hands-frame-table/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-read-webxr-hands-frame-table/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "9ca5622e81b00474f4473935e651888513f1c25f",
  "acceptanceScenarios": [
    "A WebXR Hands take read back whole or in parts logs its frames and the share of valid joints in the hands it saw.",
    "A Hands readback that never answers leaves the take Incomplete; a refused take or an inconsistent frame table is Failed.",
    "Recorder photo and Hands and WebXR Hands recording read takes through one shared reader in recording-reads.mjs.",
    "The Run launch preview output type no longer depends on the order the compiler meets its source files."
  ],
  "archiveDigest": "cdb4fe11bd05f4b080d25943cff0b2878d51d18562c83d57f6798b8d2960fd9c",
  "specDigest": "0d63e8c688b381609bb60e529dc0b04d3b7e9c7445aff27b40f2465944c301c9",
  "tasksDigest": "90d176ace93eb4af4935c2c68c066f696bbf5d960d5715adaa19702d31e530bd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
