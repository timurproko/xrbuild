# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Check 6 records the cameras with the still, slow and fast prompts, then runs bench:hands turn on that recording for TensorRT and CUDA with nothing switched by hand.
- The log gives the comparison table, a line per run with tracking fps, page fps and turn wait totals, and whether the wait helps on each engine.
- A host or hand tracker that needs Rebuild, a missing Ascendis build or a bench:hands without the turn command stops the check before it opens the cameras, naming the step to take.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-turn-wait-pc-check",
  "sourcePr": 427,
  "archive": "openspec/changes/archive/2026-12-23-add-turn-wait-pc-check/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-add-turn-wait-pc-check/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "a068f518510b15f5d6e70cfec9c7443638846885",
  "acceptanceScenarios": [
    "Check 6 records the cameras with the still, slow and fast prompts, then runs bench:hands turn on that recording for TensorRT and CUDA with nothing switched by hand.",
    "The log gives the comparison table, a line per run with tracking fps, page fps and turn wait totals, and whether the wait helps on each engine.",
    "A host or hand tracker that needs Rebuild, a missing Ascendis build or a bench:hands without the turn command stops the check before it opens the cameras, naming the step to take."
  ],
  "archiveDigest": "ec79337bc72cba8271f4b676c64054d888abddf4f52f4a885a94f468434e6384",
  "specDigest": "38657b726b8fc383589d6d1e3eaa40b9be44d87900d698c6609dc796774832ad",
  "tasksDigest": "057b3f9f70780f3c445aedc9b5ec2161563429206d32e24dfa66d3573f9676b9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
