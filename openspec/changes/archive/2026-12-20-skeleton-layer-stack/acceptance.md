# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A format 1 preset opens as one Smoothing card with its saved values.
- Smoothing then Constraints run together, within one allowance, and keep joints within the Constraints limits.
- Picking a skeleton layer adds a card, the picker greys added layers and each card removes itself.
- Build and Publish still leave correction out.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "skeleton-layer-stack",
  "sourcePr": 267,
  "archive": "openspec/changes/archive/2026-12-20-skeleton-layer-stack/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-skeleton-layer-stack/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "4cc81ce9883fd0bda946d1fe327003ab211d41a9",
  "acceptanceScenarios": [
    "A format 1 preset opens as one Smoothing card with its saved values.",
    "Smoothing then Constraints run together, within one allowance, and keep joints within the Constraints limits.",
    "Picking a skeleton layer adds a card, the picker greys added layers and each card removes itself.",
    "Build and Publish still leave correction out."
  ],
  "archiveDigest": "c70369d29167c41ad3fbd85e1adc000530bafc61bf6d5147fb3ea8a15375b35c",
  "specDigest": "4da3a2ca74a769847a097fcd68d49c8b57f376aaec44e377345fdd8279d721cf",
  "tasksDigest": "6684c5fd708554ee5553e22c9073b1cc739dd1a884ef74aa78f1dbdae71dd2da",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
