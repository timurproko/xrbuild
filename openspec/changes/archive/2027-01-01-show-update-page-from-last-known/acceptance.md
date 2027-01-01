# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- After an Update, the new page shows the apps and settings the page before it knew while the new panel's first reads run.
- Start, Build and Publish are disabled and say Refreshing until the new panel has answered, and Restarting stays up meanwhile.
- Between an Update and its restart, a change notice reads no apps from the panel still running the code from before the Update.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "show-update-page-from-last-known",
  "sourcePr": 842,
  "archive": "openspec/changes/archive/2027-01-01-show-update-page-from-last-known/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-show-update-page-from-last-known/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "dd0ea9081fa6e854e96a6132892335b208e527ee",
  "acceptanceScenarios": [
    "After an Update, the new page shows the apps and settings the page before it knew while the new panel's first reads run.",
    "Start, Build and Publish are disabled and say Refreshing until the new panel has answered, and Restarting stays up meanwhile.",
    "Between an Update and its restart, a change notice reads no apps from the panel still running the code from before the Update."
  ],
  "archiveDigest": "0476192f3c9bbde54b4f0d4a3ef993e91909c1020e379a62236b0b67984c851b",
  "specDigest": "883b73a8aa82fb9a5c3d902347301a46d34afd74504133fcd4a207cc9fa630d1",
  "tasksDigest": "dd6121a5d515a28ab24e3424815e078cc947be11bf03124ad9165235a6a16f33",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
