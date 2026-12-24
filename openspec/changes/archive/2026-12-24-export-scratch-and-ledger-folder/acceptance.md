# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Export ZIP finishes while an agent rewrites a proof under the app's .artifacts folder, and the export holds no .artifacts entry.
- Staging recovery records kept staging folders in the cleanup ledger for a home below a second NTFS drive's root, without the not private local state warning.
- The ledger folder created there is owned by and open only to the current user.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "export-scratch-and-ledger-folder",
  "sourcePr": 439,
  "archive": "openspec/changes/archive/2026-12-24-export-scratch-and-ledger-folder/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-export-scratch-and-ledger-folder/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "aa650078f5a82be62d65217e693542c859ac6178",
  "acceptanceScenarios": [
    "Export ZIP finishes while an agent rewrites a proof under the app's .artifacts folder, and the export holds no .artifacts entry.",
    "Staging recovery records kept staging folders in the cleanup ledger for a home below a second NTFS drive's root, without the not private local state warning.",
    "The ledger folder created there is owned by and open only to the current user."
  ],
  "archiveDigest": "6496bc4232fee4ac9dd56bf52e5feb1c70d1e69fd8c9e5446a2074319cb4786f",
  "specDigest": "16ebb166bea27794876f428f20dbbcfbce79f11a04b0c082fc1ab8672ef547c6",
  "tasksDigest": "784943d849afffb29a42fdefc54861c9def49a354266e969d4ed6e4d2dc3f1c4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
