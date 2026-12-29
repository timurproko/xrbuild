# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Build version appears directly below Uptime as a normal Session row.
- The running package shows its frozen version, and a managed Run shows its launch version.
- Unknown versions show dashes, and Session item settings can hide the row.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "show-session-build-version",
  "sourcePr": 638,
  "archive": "openspec/changes/archive/2026-12-29-show-session-build-version/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-show-session-build-version/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "6a79381a423c01db98e25ad069d998c33640070b",
  "acceptanceScenarios": [
    "Build version appears directly below Uptime as a normal Session row.",
    "The running package shows its frozen version, and a managed Run shows its launch version.",
    "Unknown versions show dashes, and Session item settings can hide the row."
  ],
  "archiveDigest": "5a7a753ddc48d2f0df482d7cb3bc0401e386b11e42b44da1064ef0c63039f906",
  "specDigest": "7138f6fe52ddd846c46a27ae6848b58fff9dedf86a372eeb8ed70ac80eeae2e4",
  "tasksDigest": "ce5ff89b0f81a64cc1ae5f69278eb69026fe4b6b128caf4f4645874f529664e2",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
