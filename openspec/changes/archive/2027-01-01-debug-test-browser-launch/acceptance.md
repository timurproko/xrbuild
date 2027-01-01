# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- App launch on Browser started from a browser opens its app in that browser, never in the panel's own runtime.
- A Browser launch asked for by a program that is not a browser starts nothing and names that program in its refusal.
- Play on Browser from the panel page still opens the app in the browser that pressed Play.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-test-browser-launch",
  "sourcePr": 860,
  "archive": "openspec/changes/archive/2027-01-01-debug-test-browser-launch/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-debug-test-browser-launch/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "24f84c8d9e27e8bdd59a1179578451a735353865",
  "acceptanceScenarios": [
    "App launch on Browser started from a browser opens its app in that browser, never in the panel's own runtime.",
    "A Browser launch asked for by a program that is not a browser starts nothing and names that program in its refusal.",
    "Play on Browser from the panel page still opens the app in the browser that pressed Play."
  ],
  "archiveDigest": "e15b3fa13831f9bc5a45b839cbe1ccbb19531287e4eeb6b9978e84741b6be7bb",
  "specDigest": "ceb2f4eb63d6cbd27db070b661e5f7ae2a1effbcf4ca8c24ad0e333581009f99",
  "tasksDigest": "15f71e1aab405a37691d8f8bece953ddc574539b2415eb0a45b73e66c9dab156",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
