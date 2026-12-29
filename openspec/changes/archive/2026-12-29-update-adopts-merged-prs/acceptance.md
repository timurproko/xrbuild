# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Update moves a branch past local commits that a squash-merged pull request already carries, keeping unsaved work
- The old branch tip stays at a hidden backup ref that Logs name together with the undo command
- Commits outside a proven pull request are replayed, and a same-line clash holds with save-or-undo advice
- An interrupted adopted move resumes from its journal and keeps one backup
- Not done here: the wider update suite runs on CI and the final review is still open

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "update-adopts-merged-prs",
  "sourcePr": 619,
  "archive": "openspec/changes/archive/2026-12-29-update-adopts-merged-prs/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-update-adopts-merged-prs/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "59ee0ba89aca8b519505b2efe1888ad51cdea9fd",
  "acceptanceScenarios": [
    "Update moves a branch past local commits that a squash-merged pull request already carries, keeping unsaved work",
    "The old branch tip stays at a hidden backup ref that Logs name together with the undo command",
    "Commits outside a proven pull request are replayed, and a same-line clash holds with save-or-undo advice",
    "An interrupted adopted move resumes from its journal and keeps one backup",
    "Not done here: the wider update suite runs on CI and the final review is still open"
  ],
  "archiveDigest": "2c5ecc7d466c599926bca9fa66eadace5e8ed537476bf6d54490e2463ecf4fb4",
  "specDigest": "6e08342fc0f7ff55c493c148425bec63ae8ec207b89f0caf250448a71f3c56a4",
  "tasksDigest": "b971a213131fb953630c3ce88088d834d61a582ab8ccab86ee38e785ec91bbcf",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
