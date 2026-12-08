# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A Rebuild job log has a duration line for each prepared step and its main parts, and ends with a Rebuild took summary line.
- A Rebuild step that fails or is cancelled still states how long it ran, and the job fails or cancels as before.
- The benchmark measures five fixed cases with three runs each and prints a table of median step times per case.
- The benchmark skips the compiling cases with a stated reason when no native toolchain or native libraries exist.
- The measured baseline for this machine is recorded in the design of the rebuild-benchmark change.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "rebuild-benchmark",
  "sourcePr": 154,
  "archive": "openspec/changes/archive/2026-12-08-rebuild-benchmark/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-08-rebuild-benchmark/acceptance.md",
  "finalizedDate": "2026-12-08",
  "specBaseSha": "8116e6dbd6e379fdaf34fd1778abbb3f47b8c28e",
  "acceptanceScenarios": [
    "A Rebuild job log has a duration line for each prepared step and its main parts, and ends with a Rebuild took summary line.",
    "A Rebuild step that fails or is cancelled still states how long it ran, and the job fails or cancels as before.",
    "The benchmark measures five fixed cases with three runs each and prints a table of median step times per case.",
    "The benchmark skips the compiling cases with a stated reason when no native toolchain or native libraries exist.",
    "The measured baseline for this machine is recorded in the design of the rebuild-benchmark change."
  ],
  "archiveDigest": "8f2db482999db90100bfee43b974d547159094084f6537af0e44b94bf1a046b3",
  "specDigest": "d655f2ae95e34f7046c2d51ddd3ef253ab970b0e0a8de9a116362f1f64b77353",
  "tasksDigest": "22ddb052fc282985f31d4b2908d78dc2f7f0c06ad961b563711930e941e6faff",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
