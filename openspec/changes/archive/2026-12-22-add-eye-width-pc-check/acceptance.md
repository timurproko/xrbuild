# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Check 5 runs the app at Eye width Full for 40 s, then Panel for 40 s, switching the setting for that run only.
- The log gives page and hand tracking fps and the drawn size per eye at both widths, their difference and how much of each eye the display shows.
- At the end Panel stays on screen; Enter alone switches between Panel and Full, and the typed answer goes into the log.
- An unattended run skips the question and says so in the log.
- The host pacing summary reads reports in fps as well as Hz and keeps each Sync and Eye width state apart.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-eye-width-pc-check",
  "sourcePr": 419,
  "archive": "openspec/changes/archive/2026-12-22-add-eye-width-pc-check/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-add-eye-width-pc-check/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "dd89112c18368db064f4a0dfa4aeeb63934dc9e3",
  "acceptanceScenarios": [
    "Check 5 runs the app at Eye width Full for 40 s, then Panel for 40 s, switching the setting for that run only.",
    "The log gives page and hand tracking fps and the drawn size per eye at both widths, their difference and how much of each eye the display shows.",
    "At the end Panel stays on screen; Enter alone switches between Panel and Full, and the typed answer goes into the log.",
    "An unattended run skips the question and says so in the log.",
    "The host pacing summary reads reports in fps as well as Hz and keeps each Sync and Eye width state apart."
  ],
  "archiveDigest": "c6f83aec3d696bbf56b12595ade0ff315c94f9f141f81fe634f8a557054930fa",
  "specDigest": "4cb9ff00812c4d22d41c2ca8c2f0f828e96929db203c9730800992bb423c18d4",
  "tasksDigest": "c95896390a31d3fd70a89bc28e572199512366f45b4d43edf391ffe60760f442",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
