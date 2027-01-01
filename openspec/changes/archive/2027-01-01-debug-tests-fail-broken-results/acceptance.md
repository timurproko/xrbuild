# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A Recorder take stored but not opened again makes the run failed with the reason Hands take did not open again.
- A Recorder take that was never stored still makes the run incomplete, not failed.
- A Quest connection run that reads Disconnected with the cable in fails with Stays Connected while plugged in: no.
- A Live Pointer dot drawn 475 mm from its ray's tip fails the run once, naming the farthest distance.
- A photo not taken, a mono photo with its reason, or a benchmark part not compared does not fail the run by itself.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-tests-fail-broken-results",
  "sourcePr": 832,
  "archive": "openspec/changes/archive/2027-01-01-debug-tests-fail-broken-results/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-debug-tests-fail-broken-results/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "11d1c0b358ce7dc85dcce03bba4c118f107fe304",
  "acceptanceScenarios": [
    "A Recorder take stored but not opened again makes the run failed with the reason Hands take did not open again.",
    "A Recorder take that was never stored still makes the run incomplete, not failed.",
    "A Quest connection run that reads Disconnected with the cable in fails with Stays Connected while plugged in: no.",
    "A Live Pointer dot drawn 475 mm from its ray's tip fails the run once, naming the farthest distance.",
    "A photo not taken, a mono photo with its reason, or a benchmark part not compared does not fail the run by itself."
  ],
  "archiveDigest": "27a6f64c42fe379d8d4e465cda17c5046525259bdb7d850aa975290508b617b4",
  "specDigest": "37dd23638e88796db0cd4a230dc26b5735d0184ccba95c98f713e153bf0f22b6",
  "tasksDigest": "20e026b6cf33aba958de6b945e182fbcdf4e0a3781bb9cb7cb53ac76f98d28fd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
