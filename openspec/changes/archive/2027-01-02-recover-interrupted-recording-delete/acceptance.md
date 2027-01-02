# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Recordings still lists other takes after a Delete ends between its two renames; explicit recovery restores the take or finishes a committed Delete.
- Explicit recovery releases a legacy journal claim only for the named take and an ended local holder.
- Recorder startup leaves non-UUID partial folders untouched and continues removing eligible journals of deleted takes.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "recover-interrupted-recording-delete",
  "sourcePr": 947,
  "archive": "openspec/changes/archive/2027-01-02-recover-interrupted-recording-delete/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-recover-interrupted-recording-delete/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "828694538bf365469b689301ccee5a7b188d516d",
  "acceptanceScenarios": [
    "Recordings still lists other takes after a Delete ends between its two renames; explicit recovery restores the take or finishes a committed Delete.",
    "Explicit recovery releases a legacy journal claim only for the named take and an ended local holder.",
    "Recorder startup leaves non-UUID partial folders untouched and continues removing eligible journals of deleted takes."
  ],
  "archiveDigest": "2a0253f33ebe4da7db771cf16689dcbf69731d82055c774dc4b41f7a7e97e4eb",
  "specDigest": "0d05bb210664f91ea83297c82344ff868c1c7bd1ab703dd176ec313a47f4c758",
  "tasksDigest": "4b4a8c64b991ef19d2a85d9f6c0a8246d9a7cfffa00f70aa4465275ad773e59e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
