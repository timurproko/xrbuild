# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Update continuation is checked during preparation and starts only after service ownership transfers.
- Unfinished host status reads resume against the selected worker without blocking the warm handoff.
- Component readiness retains the full check because the measured content proof was slower.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "shorten-update-restart",
  "sourcePr": 934,
  "archive": "openspec/changes/archive/2027-01-02-shorten-update-restart/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-shorten-update-restart/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "74d12e90ca927e25a5e93fced64ef30222c9b987",
  "acceptanceScenarios": [
    "Update continuation is checked during preparation and starts only after service ownership transfers.",
    "Unfinished host status reads resume against the selected worker without blocking the warm handoff.",
    "Component readiness retains the full check because the measured content proof was slower."
  ],
  "archiveDigest": "162488e7d26a28421e5ae3cb6a3d83efb204c79004ecf7290f17f8add961d00e",
  "specDigest": "8ec7a7a44e0c9faec6f365d2e5425db38d6e7660f9f27b02221ed01f4a96892a",
  "tasksDigest": "07a5e096a1827ea837461d45a6cf38cdccf2606aed8c5d8c72fcd0e18b9bad78",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
