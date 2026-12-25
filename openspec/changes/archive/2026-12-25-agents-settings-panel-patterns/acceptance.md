# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Store keys in is one settings column wide, its closed and open list show only store names, and the note is the hint under it.
- The Cloudflare account shows a grey Not signed in or Unavailable pill, or a green Signed in pill, beside a normal button.
- Each API key shows a No key or Saved pill beside Add key, or Test and Replace key, with test time and usage as its hint.
- Add provider is one settings column wide and nothing says the provider list is empty.
- No OAuth client id field shows, and no request can set the Cloudflare issuer, callback port or client id.
- A build without a Cloudflare OAuth client id shows sign-in as unavailable with one hint line saying why.
- An added provider is a section flush with Key storage under a divider, with no box of its own; switched off it shows no fields, and with a key and no model chosen it says Choose a model.
- Before Cloudflare is signed in, the Relay field shows a Not set up pill, a disabled Set up relay button and a hint naming the first step.
- A ready relay with no device shows no Devices heading and no line saying the list is empty.
- While the page waits for its first answer, Store keys in and Add provider are drawn, disabled, and say Refreshing.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "agents-settings-panel-patterns",
  "sourcePr": 561,
  "archive": "openspec/changes/archive/2026-12-25-agents-settings-panel-patterns/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-agents-settings-panel-patterns/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "61a7c4bf6607ecc1c205f580ab8a6ef07b6887da",
  "acceptanceScenarios": [
    "Store keys in is one settings column wide, its closed and open list show only store names, and the note is the hint under it.",
    "The Cloudflare account shows a grey Not signed in or Unavailable pill, or a green Signed in pill, beside a normal button.",
    "Each API key shows a No key or Saved pill beside Add key, or Test and Replace key, with test time and usage as its hint.",
    "Add provider is one settings column wide and nothing says the provider list is empty.",
    "No OAuth client id field shows, and no request can set the Cloudflare issuer, callback port or client id.",
    "A build without a Cloudflare OAuth client id shows sign-in as unavailable with one hint line saying why.",
    "An added provider is a section flush with Key storage under a divider, with no box of its own; switched off it shows no fields, and with a key and no model chosen it says Choose a model.",
    "Before Cloudflare is signed in, the Relay field shows a Not set up pill, a disabled Set up relay button and a hint naming the first step.",
    "A ready relay with no device shows no Devices heading and no line saying the list is empty.",
    "While the page waits for its first answer, Store keys in and Add provider are drawn, disabled, and say Refreshing."
  ],
  "archiveDigest": "4a07442f5e43c77effb5a635a0e6a137ebd6fe4e1cd6f89da253f16faba2d080",
  "specDigest": "47436ab39aac62f17af336bcbb22f74e13aa6a5461cdb76dfa5f8cf4b8a4896e",
  "tasksDigest": "bef003a78545c030c1f7e8f7b9067420874048347b26d1d7cf23037f4fd90f75",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
