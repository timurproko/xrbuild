# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An app that declares no subtab shows the same App card as before, folded and expanded.
- An app with an Audio section marked subtab shows the small tabs General and Audio at the top of its App tab.
- A library heading marked subtab splits its parameters into small tabs, and parameters before the first stay shown.
- A small tab and its section's tab show a warning dot when a chosen microphone is not connected.
- The declaration check refuses subtab on a parameter, with when, as another value or a ninth time in one library.
- The small tab a person picks is kept in this browser per strip and is the one shown while it still exists.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "app-settings-small-tabs",
  "sourcePr": 891,
  "archive": "openspec/changes/archive/2027-01-01-app-settings-small-tabs/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-app-settings-small-tabs/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "4c2b9414408f990ebb1991e60b2218ffbefa3018",
  "acceptanceScenarios": [
    "An app that declares no subtab shows the same App card as before, folded and expanded.",
    "An app with an Audio section marked subtab shows the small tabs General and Audio at the top of its App tab.",
    "A library heading marked subtab splits its parameters into small tabs, and parameters before the first stay shown.",
    "A small tab and its section's tab show a warning dot when a chosen microphone is not connected.",
    "The declaration check refuses subtab on a parameter, with when, as another value or a ninth time in one library.",
    "The small tab a person picks is kept in this browser per strip and is the one shown while it still exists."
  ],
  "archiveDigest": "28357a42ff3624442ac6fdc9122a1315efe5bdeff1e4b28140800dbfecd053ff",
  "specDigest": "15c670ee29a81534799e4e1b8c635e78659bdbe77e3ed153a639cc95690cade6",
  "tasksDigest": "174de5e89d3b4dd1429311dbe1200aa7cbcf11b2bd03dc9f17cbe63ebd250217",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
