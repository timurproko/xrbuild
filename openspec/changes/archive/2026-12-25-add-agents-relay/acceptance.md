# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A package built with Allow AI on carries only the relay address and the app id, and no key, token or private key.
- A signed call that is replayed, stale, altered or from an unknown device or another app is refused by the relay.
- A published page always waits for approval and shows a 4-character code until the owner allows it.
- Settings > Agents lists devices with Allow, Deny and Revoke and shows each relay setting with what it does.
- Relay setup needs a consent naming the price and waits while Key storage is This PC.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-agents-relay",
  "sourcePr": 557,
  "archive": "openspec/changes/archive/2026-12-25-add-agents-relay/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-add-agents-relay/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "97b8bc090e23199fc2460dedd9591bfe1cd7cdf2",
  "acceptanceScenarios": [
    "A package built with Allow AI on carries only the relay address and the app id, and no key, token or private key.",
    "A signed call that is replayed, stale, altered or from an unknown device or another app is refused by the relay.",
    "A published page always waits for approval and shows a 4-character code until the owner allows it.",
    "Settings > Agents lists devices with Allow, Deny and Revoke and shows each relay setting with what it does.",
    "Relay setup needs a consent naming the price and waits while Key storage is This PC."
  ],
  "archiveDigest": "b7c7ccddc95bdf6a1cd9c28d54f3547b8da28a592a7fcd141481fe21449cc2fe",
  "specDigest": "faa0bad53144784c4afa9dd2c4dfad039d1f92258eb76bbaebd345ab56c82463",
  "tasksDigest": "4ada56cf692ea1b359b86dc9f6f0c1853b4d1c8150d294504de9a2e5ce5c8dba",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
