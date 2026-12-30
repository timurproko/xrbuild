# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Headset Build toolbar uses the Cable-style dropdown with Embedded first and Published second.
- An unset mode opens as Embedded, and saved checkbox choices continue to select the same package behavior without migration.
- Published uses the existing publication requirement, and returning to Embedded removes that requirement.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-build-mode-pill",
  "sourcePr": 672,
  "archive": "openspec/changes/archive/2026-12-30-headset-build-mode-pill/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-headset-build-mode-pill/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "ac5549f483acc335ea2af6fa41237547116e2245",
  "acceptanceScenarios": [
    "The Headset Build toolbar uses the Cable-style dropdown with Embedded first and Published second.",
    "An unset mode opens as Embedded, and saved checkbox choices continue to select the same package behavior without migration.",
    "Published uses the existing publication requirement, and returning to Embedded removes that requirement."
  ],
  "archiveDigest": "264d7df211addbfc407b98a5250e4807cfb23af3a65354212b48165c177bf4d1",
  "specDigest": "e9c9f923b7377aa8be749d52efe9067367940e4b8c1bcb0fc39f89a25ea6e70e",
  "tasksDigest": "27411065c7d59f4cba442bac7223f8eac113027eaca9fb39f79dc0ea93e362b3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
