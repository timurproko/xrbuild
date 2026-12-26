# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A confirmed missing cloud secret or gateway configuration clears Saved and Ready without removing the provider or replaying requests.
- The saved-key and device tables show monthly usage and retain their distinct row actions.
- Key storage keeps its selection visible and hides dependent sections until a store is chosen.
- The sign-in result reflects the completed authorization without showing OAuth details in its page.
- The app AI tab identifies the single key and has an explicit unconfigured state without changing routing.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "sync-agents-saved-keys",
  "sourcePr": 580,
  "archive": "openspec/changes/archive/2026-12-26-sync-agents-saved-keys/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-26-sync-agents-saved-keys/acceptance.md",
  "finalizedDate": "2026-12-26",
  "specBaseSha": "a87979e3a45c7b53054d3fe9de846c91480342a8",
  "acceptanceScenarios": [
    "A confirmed missing cloud secret or gateway configuration clears Saved and Ready without removing the provider or replaying requests.",
    "The saved-key and device tables show monthly usage and retain their distinct row actions.",
    "Key storage keeps its selection visible and hides dependent sections until a store is chosen.",
    "The sign-in result reflects the completed authorization without showing OAuth details in its page.",
    "The app AI tab identifies the single key and has an explicit unconfigured state without changing routing."
  ],
  "archiveDigest": "5554aa02a87172dd6e71d89056c0616f20ee71179d45071c52b65e421d97895d",
  "specDigest": "69bbb30384810bb6f3d53d3e3eb717f092d3237225558710931250b6a5f1d7b0",
  "tasksDigest": "4854a0013df7d549deac6dff144b53d50f4aaf715379dfc63b5bb6466dc30f9f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
