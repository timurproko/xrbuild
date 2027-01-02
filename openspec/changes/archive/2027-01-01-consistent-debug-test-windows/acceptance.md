# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Every test window shows one status line under the step count and whole-test dots
- A problem shows what broke on the status line and what to do in a warning block
- A run that ends by itself keeps a result screen with the outcome and a Close button
- Every Debug test reports its substeps as one row for the whole test

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "consistent-debug-test-windows",
  "sourcePr": 919,
  "archive": "openspec/changes/archive/2027-01-01-consistent-debug-test-windows/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-consistent-debug-test-windows/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "a4c008255d67e8453558f8ba57395fcedc87d753",
  "acceptanceScenarios": [
    "Every test window shows one status line under the step count and whole-test dots",
    "A problem shows what broke on the status line and what to do in a warning block",
    "A run that ends by itself keeps a result screen with the outcome and a Close button",
    "Every Debug test reports its substeps as one row for the whole test"
  ],
  "archiveDigest": "703b1169f84b6f4f0673b234bd6ab16f1f18db3c527822812146af58c24033a3",
  "specDigest": "290f04e6b86150a42fcd2dccda191eef680771160cb2edacc238df06284183cb",
  "tasksDigest": "bd9a5a9fd20981549b6888d34853fd1d0d177d9bf34ba4b1cf25bd174fc55b6f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
