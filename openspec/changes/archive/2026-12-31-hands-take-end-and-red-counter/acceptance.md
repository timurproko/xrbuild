# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Pressing the pressed capture button during a Hands take saves it and leaves Record hands ready for the next take
- A take that ends by the time limit, the app stopping or the headset sleeping leaves the capture button ready
- A new take and a photo start after any take ended, without restarting XR Build
- Each ended take adds one Logs line with its id, why it ended, its length and its partial reason
- While a take records, the run status shows only a red 00:00 counter, and screen readers and the tooltip read Recording with the time
- Saving a take or a photo shows Saving in the same red, then the run's own status returns

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hands-take-end-and-red-counter",
  "sourcePr": 768,
  "archive": "openspec/changes/archive/2026-12-31-hands-take-end-and-red-counter/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-hands-take-end-and-red-counter/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "a8c5d46264b338308ad4a6d29aaa1301d83a7d21",
  "acceptanceScenarios": [
    "Pressing the pressed capture button during a Hands take saves it and leaves Record hands ready for the next take",
    "A take that ends by the time limit, the app stopping or the headset sleeping leaves the capture button ready",
    "A new take and a photo start after any take ended, without restarting XR Build",
    "Each ended take adds one Logs line with its id, why it ended, its length and its partial reason",
    "While a take records, the run status shows only a red 00:00 counter, and screen readers and the tooltip read Recording with the time",
    "Saving a take or a photo shows Saving in the same red, then the run's own status returns"
  ],
  "archiveDigest": "92058c437b2899a1ce4351fb3210da8d23beb4f468aae64d11d533b6ac51509b",
  "specDigest": "86ae001995e5fb2e2407e9056502c85c7c7d59556a07626f197e5c7ea3cad961",
  "tasksDigest": "24798aae6236225aa0d7f70929836fa06a88c9c9d29799141b6c11988f42b57c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
