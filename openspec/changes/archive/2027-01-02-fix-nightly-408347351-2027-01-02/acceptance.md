# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The App launch check with the real host passes Stop while launching on Desktop, where the panel refuses the stopped launch in its own words.
- A launch refused for any reason other than Stop still fails Stop while launching on both platforms.
- The huge Hands take test fails when the viewer takes a second or more to show the menu after a press, whatever the test process is doing.
- The Debug question and CI planner tests that failed the same night pass on main since the fix merged before this one.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fix-nightly-408347351-2027-01-02",
  "sourcePr": 943,
  "archive": "openspec/changes/archive/2027-01-02-fix-nightly-408347351-2027-01-02/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-fix-nightly-408347351-2027-01-02/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "2a54f5aa2cd44411bd111f81fad8d10f24e82d53",
  "acceptanceScenarios": [
    "The App launch check with the real host passes Stop while launching on Desktop, where the panel refuses the stopped launch in its own words.",
    "A launch refused for any reason other than Stop still fails Stop while launching on both platforms.",
    "The huge Hands take test fails when the viewer takes a second or more to show the menu after a press, whatever the test process is doing.",
    "The Debug question and CI planner tests that failed the same night pass on main since the fix merged before this one."
  ],
  "archiveDigest": "ce0a905834a3b8fd9076ed0307cda36d64ce9518eee5d639853d21c12c00235c",
  "specDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "tasksDigest": "c7c6d395e17b24ba6fef5b32ae1376d2f5538ec073db85d6fbb5ea00412be2f7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
