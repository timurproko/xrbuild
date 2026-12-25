# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Store keys in is one settings column wide, its closed and open list show only store names, and the note is the hint under it.
- The Cloudflare account shows a grey Not signed in or Unavailable pill, or a green Signed in pill, beside a normal button.
- Each API key shows a No key or Saved pill beside Add key, or Test and Replace key, with test time and usage as its hint.
- Add provider is one settings column wide and nothing says the provider list is empty.
- No OAuth client id field shows, and no request can set the Cloudflare issuer, callback port or client id.
- A build without a Cloudflare OAuth client id shows sign-in as unavailable with one hint line saying why.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "agents-settings-panel-patterns",
  "sourcePr": 561,
  "archive": "openspec/changes/archive/2026-12-25-agents-settings-panel-patterns/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-agents-settings-panel-patterns/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "aaecf94dd3b9948f4fd434ce7f54d063bcbb3ad4",
  "acceptanceScenarios": [
    "Store keys in is one settings column wide, its closed and open list show only store names, and the note is the hint under it.",
    "The Cloudflare account shows a grey Not signed in or Unavailable pill, or a green Signed in pill, beside a normal button.",
    "Each API key shows a No key or Saved pill beside Add key, or Test and Replace key, with test time and usage as its hint.",
    "Add provider is one settings column wide and nothing says the provider list is empty.",
    "No OAuth client id field shows, and no request can set the Cloudflare issuer, callback port or client id.",
    "A build without a Cloudflare OAuth client id shows sign-in as unavailable with one hint line saying why."
  ],
  "archiveDigest": "1b198104151038074e96f0a68c3b70e1ddab02d177738781e33efd59423c2c71",
  "specDigest": "2529eec5c85ba39d09c990484c912fc25045a01f256c0f9b61add36ed2082189",
  "tasksDigest": "d921b3629cf73139d4beb211a771e789e728b9ee93fa34c65a98a4f7e2f1cbec",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
