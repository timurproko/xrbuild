# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A Headset stereo photos run with a mono photo reads incomplete with Cable MR: Mono photo.
- A present run whose host did not present at the next refresh with the option on reads incomplete with Option on: not presented at the next refresh.
- A TensorRT replay that fell back to CUDA reads incomplete with TensorRT fell back to CUDA.
- A full Tracker tuning run whose fresh frames comparison stops fails with Fresh frames: bench:hands fresh stopped with code 1.
- A reading that is valid but does not hold, such as tracking fps that drops with the camera view on, still reads done.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-tests-valid-readings",
  "sourcePr": 843,
  "archive": "openspec/changes/archive/2027-01-01-debug-tests-valid-readings/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-debug-tests-valid-readings/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "dd0ea9081fa6e854e96a6132892335b208e527ee",
  "acceptanceScenarios": [
    "A Headset stereo photos run with a mono photo reads incomplete with Cable MR: Mono photo.",
    "A present run whose host did not present at the next refresh with the option on reads incomplete with Option on: not presented at the next refresh.",
    "A TensorRT replay that fell back to CUDA reads incomplete with TensorRT fell back to CUDA.",
    "A full Tracker tuning run whose fresh frames comparison stops fails with Fresh frames: bench:hands fresh stopped with code 1.",
    "A reading that is valid but does not hold, such as tracking fps that drops with the camera view on, still reads done."
  ],
  "archiveDigest": "e9a20f0da1723b61d9bd5a71c19b2ddcd6e15a381a71a90dc4f273988e87f8bf",
  "specDigest": "d3936f1e449ee7b1be1d4e257a994a5da8d2841a94b07115a13250936b755097",
  "tasksDigest": "786ab48fef7c75361bd78542ea56ac9be6adf8edfbe633542808bf2b4ad566a3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
