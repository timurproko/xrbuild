# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With the option off the host presents as before.
- With the option on a new page picture is presented at the next free slot, never later than the next one.
- The present check runs unattended and prints the present call, present to sync, draw to paint, sample to sync, page fps, tracking fps and repeated refreshes for both, then a verdict.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "present-next-refresh",
  "sourcePr": 434,
  "archive": "openspec/changes/archive/2026-12-23-present-next-refresh/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-present-next-refresh/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "c01769531bf2967b10b78f04833cb73ae87ffaf7",
  "acceptanceScenarios": [
    "With the option off the host presents as before.",
    "With the option on a new page picture is presented at the next free slot, never later than the next one.",
    "The present check runs unattended and prints the present call, present to sync, draw to paint, sample to sync, page fps, tracking fps and repeated refreshes for both, then a verdict."
  ],
  "archiveDigest": "6de054232a789b5ca7f9c30e6156648ec15ae8ccf35b825c84db7984cd1ac840",
  "specDigest": "b35f0abcf926cf92728644cec400666faf7cfb7abe8351e66f470d3b58020b0e",
  "tasksDigest": "664641926f63f86695edb4f154da2a8e57edd802da67b6b67629240228fe4288",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
