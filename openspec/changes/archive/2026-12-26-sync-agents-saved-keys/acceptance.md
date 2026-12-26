# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A confirmed missing cloud secret or gateway configuration clears Saved and Ready without removing the provider or replaying requests.
- The saved-key and device tables show monthly usage and retain their distinct row actions.
- Key storage keeps its selection visible and hides dependent sections until a store is chosen.
- The sign-in result reflects the completed authorization without showing OAuth details in its page.
- The app AI tab identifies the single key and has an explicit unconfigured state without changing routing.
- Redrawing Settings during a New devices write leaves other controls available. The dropdown reflects a successful save or re-enables unchanged with an error on failure.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "sync-agents-saved-keys",
  "sourcePr": 580,
  "archive": "openspec/changes/archive/2026-12-26-sync-agents-saved-keys/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-26-sync-agents-saved-keys/acceptance.md",
  "finalizedDate": "2026-12-26",
  "specBaseSha": "ade5db74479e43779281bef3abdd7e62fba78ed7",
  "acceptanceScenarios": [
    "A confirmed missing cloud secret or gateway configuration clears Saved and Ready without removing the provider or replaying requests.",
    "The saved-key and device tables show monthly usage and retain their distinct row actions.",
    "Key storage keeps its selection visible and hides dependent sections until a store is chosen.",
    "The sign-in result reflects the completed authorization without showing OAuth details in its page.",
    "The app AI tab identifies the single key and has an explicit unconfigured state without changing routing.",
    "Redrawing Settings during a New devices write leaves other controls available. The dropdown reflects a successful save or re-enables unchanged with an error on failure."
  ],
  "archiveDigest": "6344198526673f586fd4de73cc70e2bf677705764587b3d4c3cd42a37ea80a9e",
  "specDigest": "b1d065d18dec5eb348782cb8668f36fba49f57ac9518082f226a3a13d1db57b2",
  "tasksDigest": "4854a0013df7d549deac6dff144b53d50f4aaf715379dfc63b5bb6466dc30f9f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
