# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A worker blocked in a test and a worker with a leaked listener both fail by file name, while a later queued file still completes.
- Browser teardown releases the diagnostic pipe at its limit, and the Rebuild panel closes before its workspace is removed.
- The Plugins inventory remains visible without a progress notice during a held scan, and the error appears when discovery fails.
- The embedded recorder opens the real Hands page after initial discovery, exercises its library, and retains browser diagnostics outside scratch on failure.
- A new build animates in after its inventory event, only the hovered row reveals Delete, and the live-input menu follows layout without delaying value changes.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "bound-control-panel-test-stalls",
  "sourcePr": 574,
  "archive": "openspec/changes/archive/2026-12-26-bound-control-panel-test-stalls/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-26-bound-control-panel-test-stalls/acceptance.md",
  "finalizedDate": "2026-12-26",
  "specBaseSha": "91934d6a48b3b6c3d7dece94f9d99b10fa75dbe4",
  "acceptanceScenarios": [
    "A worker blocked in a test and a worker with a leaked listener both fail by file name, while a later queued file still completes.",
    "Browser teardown releases the diagnostic pipe at its limit, and the Rebuild panel closes before its workspace is removed.",
    "The Plugins inventory remains visible without a progress notice during a held scan, and the error appears when discovery fails.",
    "The embedded recorder opens the real Hands page after initial discovery, exercises its library, and retains browser diagnostics outside scratch on failure.",
    "A new build animates in after its inventory event, only the hovered row reveals Delete, and the live-input menu follows layout without delaying value changes."
  ],
  "archiveDigest": "59f8e28a9ffda89bb50a5dfebcb603c74276b9bd0fd413e5a1e378e7d0419452",
  "specDigest": "018d4c0a353aafd94a07305e2c132372ad510fee8a3976ba410b2a3ed19342ad",
  "tasksDigest": "bc557974baf6f6330d74199ef1bff877e294b42d8b84e94ef2c26d463aa6c3fc",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
