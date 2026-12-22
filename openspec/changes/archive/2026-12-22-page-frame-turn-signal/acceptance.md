# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Input plugins built against interface 1.4 can set page_frame_done and hear about each page frame in order.
- A frame whose query is unfinished after 100 ms is reported as timed out and later frames still report.
- Plugins built against interface 1.3 or earlier load and run unchanged and cost no GPU query.
- The debug guide and the plugin interface header describe the callback and its limits.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "page-frame-turn-signal",
  "sourcePr": 415,
  "archive": "openspec/changes/archive/2026-12-22-page-frame-turn-signal/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-page-frame-turn-signal/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "9bdf2eb623c72c999265dfa08da3da7f2b796160",
  "acceptanceScenarios": [
    "Input plugins built against interface 1.4 can set page_frame_done and hear about each page frame in order.",
    "A frame whose query is unfinished after 100 ms is reported as timed out and later frames still report.",
    "Plugins built against interface 1.3 or earlier load and run unchanged and cost no GPU query.",
    "The debug guide and the plugin interface header describe the callback and its limits."
  ],
  "archiveDigest": "d32f74869829907df94802a265fc2e6f117efb2800c17d6b64d8e74c205482b2",
  "specDigest": "8d79484862249ea8e64482d448016929f484fb55aca39e440bd918c8e4cde7cb",
  "tasksDigest": "8ced50cc0daacdb3c6073be38f63ac0e6bfac305bc1a0047b72583b7d1eebb10",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
