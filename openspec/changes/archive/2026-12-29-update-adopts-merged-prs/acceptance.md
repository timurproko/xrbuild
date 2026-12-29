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
  "specBaseSha": "7749acd66833bac92e7f95b8a9a1f063a7012d4d",
  "acceptanceScenarios": [
    "Update moves a branch past local commits that a squash-merged pull request already carries, keeping unsaved work",
    "The old branch tip stays at a hidden backup ref that Logs name together with the undo command",
    "Commits outside a proven pull request are replayed, and a same-line clash holds with save-or-undo advice",
    "An interrupted adopted move resumes from its journal and keeps one backup",
    "Not done here: the wider update suite runs on CI and the final review is still open"
  ],
  "archiveDigest": "c63b47a764970dc8e1e9299b3e37d39010594a05228429e8e8e3f93691a8a669",
  "specDigest": "426b0b29784969b0ea4a38789aa2e8790fa7a03bdbdc59743322cae5d83c68a2",
  "tasksDigest": "b971a213131fb953630c3ce88088d834d61a582ab8ccab86ee38e785ec91bbcf",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
