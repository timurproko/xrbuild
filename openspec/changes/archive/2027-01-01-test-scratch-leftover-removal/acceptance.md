# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A killed test run's folder in the Windows fallback is removed by a later run once its processes have exited.
- Test folders made without the runner in the Windows fallback are removed once nothing changed in them for a day.
- No fallback folder goes while a recorded or naming process runs, a file in it is open, or it was kept.
- A preview profile is removed only after every process naming it has exited; a failure writes one panel log line.
- A later Browser launch removes old preview profiles no running process names, never one of its running previews.
- Every Chrome step of the Host build and tests job sets its test scratch below the runner's temp folder.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "test-scratch-leftover-removal",
  "sourcePr": 824,
  "archive": "openspec/changes/archive/2027-01-01-test-scratch-leftover-removal/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-test-scratch-leftover-removal/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "d5763243aec6c90f746605e6ed5934d06979793d",
  "acceptanceScenarios": [
    "A killed test run's folder in the Windows fallback is removed by a later run once its processes have exited.",
    "Test folders made without the runner in the Windows fallback are removed once nothing changed in them for a day.",
    "No fallback folder goes while a recorded or naming process runs, a file in it is open, or it was kept.",
    "A preview profile is removed only after every process naming it has exited; a failure writes one panel log line.",
    "A later Browser launch removes old preview profiles no running process names, never one of its running previews.",
    "Every Chrome step of the Host build and tests job sets its test scratch below the runner's temp folder."
  ],
  "archiveDigest": "ba28359de1b88a51fba687dbfe1aa2ffcf8581c794f0918d153eb2bd2b6094cd",
  "specDigest": "5509e17af1c46913aef2909ae612cc80b7b1ba77346c9258714e74d3875ba0e7",
  "tasksDigest": "d4872efd78571904a7f5e35447412c07988094d3ce6d2fcb92d6576c759e38db",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
