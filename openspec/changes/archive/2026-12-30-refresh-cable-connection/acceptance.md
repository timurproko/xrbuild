# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Cable checks reject stale inventory and avoid shared server restarts or broad device resets.
- Refresh results are based on authorized USB inventory and keep existing diagnostics available.
- Windows USB recovery on a physical headset remains subject to a separate device check.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "refresh-cable-connection",
  "sourcePr": 674,
  "archive": "openspec/changes/archive/2026-12-30-refresh-cable-connection/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-refresh-cable-connection/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "ac5549f483acc335ea2af6fa41237547116e2245",
  "acceptanceScenarios": [
    "Cable checks reject stale inventory and avoid shared server restarts or broad device resets.",
    "Refresh results are based on authorized USB inventory and keep existing diagnostics available.",
    "Windows USB recovery on a physical headset remains subject to a separate device check."
  ],
  "archiveDigest": "d9b45846422a6b85c2a64ce643d87c56b8b8b4df2d833d677987a56fea5b0db8",
  "specDigest": "d2958ad9d9248053a91d30178915faa4e42250a84e0f5202f40e278bf4af8479",
  "tasksDigest": "bb5738a0b04531dfa129a3976b61994814d7fbac583a6454f4832270b1977b1e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
