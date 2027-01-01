# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Models are downloaded once and verified before a managed Run or Build can use them.
- A voice-enabled package contains its selected models and runs speech with the network blocked.
- The current terms acceptance is remembered for each user across applications and workspaces.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "voice-model-store",
  "sourcePr": 886,
  "archive": "openspec/changes/archive/2027-01-01-voice-model-store/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-voice-model-store/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "d0c5aaf766a17c9864f5444921f206d3bbb2c347",
  "acceptanceScenarios": [
    "Models are downloaded once and verified before a managed Run or Build can use them.",
    "A voice-enabled package contains its selected models and runs speech with the network blocked.",
    "The current terms acceptance is remembered for each user across applications and workspaces."
  ],
  "archiveDigest": "d8e4515840792e9aaf280fab72d5c354b4ebea8a49862195a1927c67466c5957",
  "specDigest": "4c468cf0b9dbbde3a9f72c7c1b092a67178d572a746a6b97bc693bea47b3b81a",
  "tasksDigest": "b689736b7c1dc7f116d08a9cca85577550b5038933fec8e0d22f9d5cf363fa7d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
