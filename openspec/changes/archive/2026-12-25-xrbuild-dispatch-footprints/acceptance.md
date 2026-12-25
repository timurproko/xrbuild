# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A manual dispatch of CI records footprints and browser-served modules the same way as the scheduled run.
- The footprint merge runs whenever the plan succeeded and the run was not cancelled, so a failing test group still yields a merged map.
- Pull request and push runs still record no footprints and merge no map.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "xrbuild-dispatch-footprints",
  "sourcePr": 527,
  "archive": "openspec/changes/archive/2026-12-25-xrbuild-dispatch-footprints/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-xrbuild-dispatch-footprints/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "73e086e94bc6edd694979df0773a16844404add8",
  "acceptanceScenarios": [
    "A manual dispatch of CI records footprints and browser-served modules the same way as the scheduled run.",
    "The footprint merge runs whenever the plan succeeded and the run was not cancelled, so a failing test group still yields a merged map.",
    "Pull request and push runs still record no footprints and merge no map."
  ],
  "archiveDigest": "c533cd024a2cafc51c1c275e4261faaa9c1b07c2768eef4759e612d417013fc5",
  "specDigest": "2de2ec7bb0d58c795ef734aeebe1994e0d5944f291faa05765e09e092358fb04",
  "tasksDigest": "5de49d8034a972887de69e9024fb14a03ec0b5ad0c0ae309f0593e81ca336704",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
