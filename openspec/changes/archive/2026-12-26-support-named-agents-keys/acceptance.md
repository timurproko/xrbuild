# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- One AI provider can hold several named keys in Settings > Agents, each listed with its own tokens, status and actions.
- Each key saved in the cloud key store has its own secret and gateway configuration; deleting one leaves the others working.
- The key saved before this change becomes its provider's default key, with nothing changed in the Cloudflare account.
- An app's AI tab chooses Provider default or one named key, and its panel runs, packages and published pages use that key.
- When an app's chosen key is deleted, its calls are refused and its AI tab shows Deleted key (not available) until another is chosen.
- A relay set up by an earlier version is updated in place once, keeping its tokens and devices.
- A saved key's or device's three-dot menu opens on a click, and its actions can be chosen.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "support-named-agents-keys",
  "sourcePr": 581,
  "archive": "openspec/changes/archive/2026-12-26-support-named-agents-keys/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-26-support-named-agents-keys/acceptance.md",
  "finalizedDate": "2026-12-26",
  "specBaseSha": "184ea5433a3e5241c63695778a30b53e5b216275",
  "acceptanceScenarios": [
    "One AI provider can hold several named keys in Settings > Agents, each listed with its own tokens, status and actions.",
    "Each key saved in the cloud key store has its own secret and gateway configuration; deleting one leaves the others working.",
    "The key saved before this change becomes its provider's default key, with nothing changed in the Cloudflare account.",
    "An app's AI tab chooses Provider default or one named key, and its panel runs, packages and published pages use that key.",
    "When an app's chosen key is deleted, its calls are refused and its AI tab shows Deleted key (not available) until another is chosen.",
    "A relay set up by an earlier version is updated in place once, keeping its tokens and devices.",
    "A saved key's or device's three-dot menu opens on a click, and its actions can be chosen."
  ],
  "archiveDigest": "5924c3eb7e005c78b5c98f7403da1d021ef46fe56e435a66a13af4d7b0cabbeb",
  "specDigest": "ed1d20c0a262e88ba5089d2f5a3fc06472e7d045d045b1c96a25d758af7e4c5a",
  "tasksDigest": "7a2200eb078d3e17a74960d8562a170e7f9d97811f62941b1392e3a89bf01204",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
