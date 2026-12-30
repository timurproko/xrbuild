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
  "specBaseSha": "94c194b637707aed9f4ee642754b90fe2e3e14ea",
  "acceptanceScenarios": [
    "Cable checks reject stale inventory and avoid shared server restarts or broad device resets.",
    "Refresh results are based on authorized USB inventory and keep existing diagnostics available.",
    "Windows USB recovery on a physical headset remains subject to a separate device check."
  ],
  "archiveDigest": "33554a135fb016fec9dd394497fadee0e10cce9eba460810cd523bfc9e000131",
  "specDigest": "76316b38481d961778ba63738c3de0583ac118597c8fd7227c4187ce8b3e97a6",
  "tasksDigest": "4a51cdcd149a49c195137cbf0202a6adfe6e84c5d29265ea51c02a88f66e77a3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
