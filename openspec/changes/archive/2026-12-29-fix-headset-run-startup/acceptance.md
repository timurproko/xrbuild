# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A browser launch that never reaches a ready app stops after a bounded wait and releases the failed run.
- The Run card explains the failure and offers a fresh Retry without accepting reports from the old attempt.
- A loaded browser page can wait for Enter while Logs records the stages each launch path reached.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fix-headset-run-startup",
  "sourcePr": 656,
  "archive": "openspec/changes/archive/2026-12-29-fix-headset-run-startup/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-fix-headset-run-startup/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "27bb610eec37c811ca45c2d38aaeef2177684536",
  "acceptanceScenarios": [
    "A browser launch that never reaches a ready app stops after a bounded wait and releases the failed run.",
    "The Run card explains the failure and offers a fresh Retry without accepting reports from the old attempt.",
    "A loaded browser page can wait for Enter while Logs records the stages each launch path reached."
  ],
  "archiveDigest": "27fc85ed02cd0b009afc60cd9c9974a616a40ad85533c5e2383812cbcabc4176",
  "specDigest": "825e77cee7fe2f7e0c6c2e474f136e2e1b3f28d7bc368bdc6371053f599a5c17",
  "tasksDigest": "a7c0188fc4eac9e13381118f546246d184211e03117adb5e753f79fc6c4b10c8",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
