# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A steady 45 Hz or faster tracker keeps the full page limit, including busy 49 Hz tracking.
- Sustained slow tracking can trigger a useful lower limit, but ineffective reductions return to the previous limit.
- Healthy tracking can recover from 20 to 60 fps without a ten millisecond inference ceiling, with backoff after harmful probes.
- Switching Adaptive FPS off restores the 60 fps limit and switching on starts fresh timing without a restart or a saved override.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "adapt-page-rate-to-hand-recovery",
  "sourcePr": 337,
  "archive": "openspec/changes/archive/2026-12-21-adapt-page-rate-to-hand-recovery/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-21-adapt-page-rate-to-hand-recovery/acceptance.md",
  "finalizedDate": "2026-12-21",
  "specBaseSha": "07fec5c8f0931af55f1fc74534bed3b983b845e3",
  "acceptanceScenarios": [
    "A steady 45 Hz or faster tracker keeps the full page limit, including busy 49 Hz tracking.",
    "Sustained slow tracking can trigger a useful lower limit, but ineffective reductions return to the previous limit.",
    "Healthy tracking can recover from 20 to 60 fps without a ten millisecond inference ceiling, with backoff after harmful probes.",
    "Switching Adaptive FPS off restores the 60 fps limit and switching on starts fresh timing without a restart or a saved override."
  ],
  "archiveDigest": "db42feafb139b365809606db6c17bec753c36e19b5f10e2e85e3353f34ee4e27",
  "specDigest": "fcf7584349f398e3d9aac2c881446d7175a872cc1c3db8366bb7acf2dd5667be",
  "tasksDigest": "43f534ffe40255cc3a58d40035721221a4d137894721ecdbdfea8775c76718f8",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
