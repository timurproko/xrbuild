# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The notice reads Reloading... and matches the Jobs, Logs, Debug and Recordings text size.
- The spinner follows the size of the reload text before and after the main status bar mounts.
- Reload triggers and timing are unchanged by this presentation change.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "shorten-reload-notice",
  "sourcePr": 284,
  "archive": "openspec/changes/archive/2026-12-20-shorten-reload-notice/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-shorten-reload-notice/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "753001ad1919446a4adb16f507470da1477de78a",
  "acceptanceScenarios": [
    "The notice reads Reloading... and matches the Jobs, Logs, Debug and Recordings text size.",
    "The spinner follows the size of the reload text before and after the main status bar mounts.",
    "Reload triggers and timing are unchanged by this presentation change."
  ],
  "archiveDigest": "b1a6dcee193a233d01b315806a6f260e96defb925b9efd90039ace7d191c0962",
  "specDigest": "7c9dc09e2bac5c436b8f58d5938ec1cde75897b11876b8e4e650afd14cda189a",
  "tasksDigest": "65a2084a9d7319df1061321710d345b32470f1ab62c2930e3e09b6c777d59617",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
