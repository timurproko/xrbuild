# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Without input-tracker-bench.exe, check 6 stops at its preflight step, before it closes any app or asks for a recording, and says to use Update, then Rebuild.
- Check 4 stops the same way before its recording step and makes no recording folder.
- With the exe in the workspace's plugins/input-tracker/bin, or named by XRB_TRACKER_BENCH_EXE, check 6 logs that file and records as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "check-bench-exe-before-recording",
  "sourcePr": 438,
  "archive": "openspec/changes/archive/2026-12-23-check-bench-exe-before-recording/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-check-bench-exe-before-recording/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "e20b25c6bdbe8401f8e91b7e902dd5557b2aa2e1",
  "acceptanceScenarios": [
    "Without input-tracker-bench.exe, check 6 stops at its preflight step, before it closes any app or asks for a recording, and says to use Update, then Rebuild.",
    "Check 4 stops the same way before its recording step and makes no recording folder.",
    "With the exe in the workspace's plugins/input-tracker/bin, or named by XRB_TRACKER_BENCH_EXE, check 6 logs that file and records as before."
  ],
  "archiveDigest": "bede5a1ce7c100bb58670be6f1a3a88b2f975112c6a901d49123c4437e4553f2",
  "specDigest": "b487898be0c726d4d1ba18801c0436691e7169166dd90fa5bc3f1b76bdcdc782",
  "tasksDigest": "4fbe738c0d37150245e1717d20b05c7efc5cc196a1825bbacdc4449d663e52a5",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
