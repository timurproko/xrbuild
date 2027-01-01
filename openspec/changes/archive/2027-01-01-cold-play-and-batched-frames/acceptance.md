# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Cold Play of a 22 MB JSON take reaches an in-process runtime sink in a median of 498 ms against 635 ms before; 5 of 10 runs are under 0.5 s
- Open gap: cold Play is not under 0.5 s in every run, because the reader's own JSON walk and parse remain, and it is not yet measured in a separately launched app
- A huge take arrives in parts of at most 1 MiB and the viewer keeps answering presses during the transfer
- Saved files and replay into apps are unchanged

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "cold-play-and-batched-frames",
  "sourcePr": 894,
  "archive": "openspec/changes/archive/2027-01-01-cold-play-and-batched-frames/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-cold-play-and-batched-frames/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "5546b8425a74718e6e234a6a379711d68a8735fe",
  "acceptanceScenarios": [
    "Cold Play of a 22 MB JSON take reaches an in-process runtime sink in a median of 498 ms against 635 ms before; 5 of 10 runs are under 0.5 s",
    "Open gap: cold Play is not under 0.5 s in every run, because the reader's own JSON walk and parse remain, and it is not yet measured in a separately launched app",
    "A huge take arrives in parts of at most 1 MiB and the viewer keeps answering presses during the transfer",
    "Saved files and replay into apps are unchanged"
  ],
  "archiveDigest": "949c7a43406c1ad6286bb2f5cdeb4ffbc5d8ff83101cb1bff93327f56df353b4",
  "specDigest": "68677cc97fa4811bc34a138fc92f54756a5305c43822e9dbe1c621148d35cc20",
  "tasksDigest": "397082c3fdb434370d30496395e1f173d261694dcf118a163788b31a15c27089",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
